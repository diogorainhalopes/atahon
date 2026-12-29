import { useInfiniteQuery, useMutation, useQueries, useQuery } from '@tanstack/react-query';
import ExtensionBridge from 'extension-bridge';
import type { FilterList, MangasPage, SManga, SourceInfo } from '@/types/extensions';
import { db } from '@db/client';
import { manga } from '@db/schema';
import { and, eq } from 'drizzle-orm';
import { createLimiter } from '@utils/limiter';

// ─── Query keys ───────────────────────────────────────────────────────────────

export const sourceKeys = {
  all: ['source'] as const,
  popular: (sourceId: string) => [...sourceKeys.all, sourceId, 'popular'] as const,
  latest: (sourceId: string) => [...sourceKeys.all, sourceId, 'latest'] as const,
  search: (sourceId: string, query: string) =>
    [...sourceKeys.all, sourceId, 'search', query] as const,
  firstResults: (sourceId: string, query: string) => [...sourceKeys.all, sourceId, 'firstResults', query] as const,
  filters: (sourceId: string) => [...sourceKeys.all, sourceId, 'filters'] as const,
};

// ─── Manga list hooks (infinite queries) ─────────────────────────────────────

export function usePopularManga(sourceId: string) {
  return useInfiniteQuery<MangasPage>({
    queryKey: sourceKeys.popular(sourceId),
    queryFn: ({ pageParam }) =>
      ExtensionBridge.getPopularManga(sourceId, pageParam as number),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasNextPage ? allPages.length + 1 : undefined,
    staleTime: 5 * 60_000,
  });
}

export function useLatestUpdates(sourceId: string, enabled = true) {
  return useInfiniteQuery<MangasPage>({
    queryKey: sourceKeys.latest(sourceId),
    queryFn: ({ pageParam }) =>
      ExtensionBridge.getLatestUpdates(sourceId, pageParam as number),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasNextPage ? allPages.length + 1 : undefined,
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useSearchManga(
  sourceId: string,
  query: string,
  enabled: boolean,
  activeFilters: FilterList = { filters: [] },
) {
  return useInfiniteQuery<MangasPage>({
    queryKey: [...sourceKeys.search(sourceId, query), activeFilters],
    queryFn: ({ pageParam }) =>
      ExtensionBridge.searchManga(sourceId, pageParam as number, query, activeFilters),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasNextPage ? allPages.length + 1 : undefined,
    staleTime: 5 * 60_000,
    enabled: enabled && (query.length > 0 || activeFilters.filters.length > 0),
  });
}

/** So a phone with many sources does not open a hundred connections at once. */
const takeTurn = createLimiter(6);

/** The first page of results from every source, in the order in which they answered. */
export function useSearchEverywhere(sources: SourceInfo[], query: string) {
  const results = useQueries({
    queries: sources.map((source) => ({
      queryKey: sourceKeys.firstResults(source.id, query),
      // Using the signal drops the sources still in line when the search changes.
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        takeTurn(() => ExtensionBridge.searchManga(source.id, 1, query, { filters: [] }), signal),
      enabled: query.length > 0,
      retry: false,
      staleTime: 5 * 60_000,
    })),
  });

  const all = sources.map((source, i) => ({ source, result: results[i] }));
  const answered = all
    .filter(({ result }) => result.isSuccess)
    // Later answers go below, so nothing moves under the finger.
    .sort((a, b) => a.result.dataUpdatedAt - b.result.dataUpdatedAt)
    .map(({ source, result }) => ({ source, mangas: withoutRepeats(result.data?.mangas ?? []) }));
  const failed = all.filter(({ result }) => result.isError && !result.isFetching);

  return {
    found: answered.filter(({ mangas }) => mangas.length > 0),
    empty: answered.filter(({ mangas }) => mangas.length === 0).map(({ source }) => source),
    failed: failed.map(({ source }) => source),
    searching: all.filter(({ result }) => result.isFetching).length,
    retry: () => failed.forEach(({ result }) => result.refetch()),
  };
}

/** Sources repeat entries when their list moves between two pages. */
export function withoutRepeats(mangas: SManga[]): SManga[] {
  return [...new Map(mangas.map((m) => [m.url, m])).values()];
}

export function useSourceFilters(sourceId: string) {
  return useQuery<FilterList>({
    queryKey: sourceKeys.filters(sourceId),
    queryFn: () => ExtensionBridge.getFilters(sourceId),
    staleTime: Infinity,
    enabled: !!sourceId,
  });
}

// ─── Upsert manga into DB when tapping from browse ───────────────────────────

export function useUpsertBrowseManga() {
  return useMutation({
    mutationFn: async ({
      sourceId,
      sourceUrl,
      title,
      thumbnailUrl,
      memo,
    }: {
      sourceId: string;
      sourceUrl: string;
      title: string;
      thumbnailUrl?: string;
      memo?: string;
    }) => {
      // Find existing record first
      const existing = await db
        .select({ id: manga.id })
        .from(manga)
        .where(and(eq(manga.sourceId, sourceId), eq(manga.sourceUrl, sourceUrl)))
        .limit(1);

      if (existing.length > 0) {
        return existing[0].id;
      }

      const rows = await db
        .insert(manga)
        .values({
          sourceId,
          sourceUrl,
          title,
          thumbnailUrl,
          memo,
          status: 0,
          inLibrary: false,
          initialized: false,
        })
        .returning({ id: manga.id });

      return rows[0].id;
    },
  });
}
