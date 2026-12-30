import { useMemo } from 'react';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import ExtensionBridge from 'extension-bridge';
import { compareChapters, type Comparison } from '@/library/matchChapters';
import { moveToSource } from '@/library/moveToSource';
import { sourceTrouble, type Trouble } from '@/library/sourceTrouble';
import type { SChapter, SManga, SourceInfo } from '@/types/extensions';
import type { LibraryManga } from '@db/queries/manga';
import type { Chapter, Manga } from '@db/schema';
import { chapterNumber } from '@utils/chapterNumber';
import { createLimiter } from '@utils/limiter';
import { titleLikeness } from '@utils/titleMatch';
import { categoryKeys } from './categories';
import { downloadKeys } from './downloads';
import { useEnabledSources, useInstalledExtensions } from './extensions';
import { historyKeys } from './history';
import { mangaKeys, useLibraryManga } from './manga';
import { sourceKeys, useSearchEverywhere } from './sources';

/** Library manga that no longer get new chapters. */
export function useTroubledManga(): { manga: LibraryManga; trouble: Trouble }[] {
  const { data: library } = useLibraryManga();
  const { data: extensions } = useInstalledExtensions();
  return useMemo(() => {
    const installed = extensions && new Set(extensions.flatMap((ext) => ext.sources.map((s) => s.id)));
    return (library ?? []).flatMap((manga) => {
      const trouble = sourceTrouble(manga, installed);
      return trouble ? [{ manga, trouble }] : [];
    });
  }, [library, extensions]);
}

const PER_SOURCE = 3;
const ALIKE = 0.35;
const takeTurn = createLimiter(4);

export interface Candidate {
  source: SourceInfo;
  found: SManga;
  likeness: number;
  /** Undefined while loading and after a failure. */
  chapters?: SChapter[];
  comparison?: Comparison<Chapter>;
  failed: boolean;
}

/** The same manga on the other sources that are on, with what each would mean for the reader. */
export function useCandidates(manga: Manga, chapters: Chapter[], query: string) {
  const { data: enabled } = useEnabledSources();
  const sources = useMemo(() => enabled.filter((s) => s.id !== manga.sourceId), [enabled, manga.sourceId]);
  const search = useSearchEverywhere(sources, query);

  const likely = search.found.flatMap(({ source, mangas }) =>
    mangas
      .map((found) => ({
        source,
        found,
        likeness: Math.max(titleLikeness(found.title, manga.title), titleLikeness(found.title, query)),
      }))
      .filter(({ likeness }) => likeness >= ALIKE)
      .sort((a, b) => b.likeness - a.likeness)
      .slice(0, PER_SOURCE),
  );
  const lists = useQueries({
    queries: likely.map(({ source, found }) => ({
      queryKey: sourceKeys.chapters(source.id, found.url),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        takeTurn(
          () =>
            ExtensionBridge.getChapterList(source.id, { url: found.url, title: found.title, memo: found.memo ?? null }),
          signal,
        ),
      retry: false,
      staleTime: 5 * 60_000,
    })),
  });

  const candidates = likely.map((candidate, i): Candidate => {
    const list = lists[i];
    const numbered = list.data?.map((ch) => ({
      name: ch.name,
      scanlator: ch.scanlator,
      chapterNumber: chapterNumber(ch.chapter_number, ch.name, candidate.found.title),
    }));
    return {
      ...candidate,
      chapters: list.data,
      comparison: numbered && compareChapters(chapters, numbered),
      failed: list.isError && !list.isFetching,
    };
  });
  const comparing = lists.some((list) => list.isFetching);
  return {
    sources,
    // Sorted once, when all is known, so rows do not keep changing places.
    candidates: search.searching > 0 || comparing ? candidates : candidates.sort(bestFirst),
    searching: search.searching,
    failed: search.failed,
    retry: search.retry,
  };
}

function bestFirst(a: Candidate, b: Candidate): number {
  const usable = (c: Candidate) => (c.comparison && c.comparison.latest !== null ? 1 : 0);
  return (
    usable(b) - usable(a) ||
    Math.round(b.likeness * 5) - Math.round(a.likeness * 5) ||
    (b.comparison?.kept.length ?? 0) - (a.comparison?.kept.length ?? 0) ||
    (b.comparison?.ahead ?? 0) - (a.comparison?.ahead ?? 0)
  );
}

export function useMoveToSource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: moveToSource,
    onSettled: () =>
      Promise.all(
        [mangaKeys.all, historyKeys.all, downloadKeys.all, categoryKeys.all].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
