import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import ExtensionBridge from 'extension-bridge';
import {
  getContinueReading,
  getMangaById,
  getKnownManga,
  getChaptersForManga,
  markChaptersRead,
  markChaptersUnread,
  bulkUpsertHistory,
  deleteHistoryForChapters,
} from '@db/queries/reader';
import {
  getLibraryManga,
  getLibrarySourceUrls,
  getLatestReadChapters,
  getLastReadChapterForResume,
  getLibraryUpdates,
  updateMangaDetails,
  toggleMangaInLibrary,
  setMangaSmartDownloads,
  getLibraryChapterCounts,
  updateMangaLastRead,
  type ChapterCount,
} from '@db/queries/manga';
import type { Manga } from '@db/schema';
import { deleteReadDownloads } from '@/library/cleanUpDownloads';
import { refreshChapters } from '@/library/refreshChapters';
import { updateLibrary } from '@/library/updateLibrary';
import { historyKeys } from '@queries/history';
import { pagedOptions } from './paged';
import { deleteMangaDownloads, downloadKeys } from '@queries/downloads';

// ─── Query keys ───────────────────────────────────────────────────────────────

export const mangaKeys = {
  all: ['manga'] as const,
  library: () => [...mangaKeys.all, 'library'] as const,
  updates: () => [...mangaKeys.all, 'updates'] as const,
  detail: (id: number) => [...mangaKeys.all, 'detail', id] as const,
  chapters: (mangaId: number) => [...mangaKeys.all, 'chapters', mangaId] as const,
  chapterCounts: () => [...mangaKeys.library(), 'chapterCounts'] as const,
};

// ─── Queries ──────────────────────────────────────────────────────────────────

export function useLibraryManga() {
  return useQuery<Manga[]>({
    queryKey: mangaKeys.library(),
    queryFn: getLibraryManga,
  });
}

export function useMangaDetail(mangaId: number) {
  return useQuery<Manga | undefined>({
    queryKey: mangaKeys.detail(mangaId),
    queryFn: () => getMangaById(mangaId),
    staleTime: Infinity,
  });
}

export function useMangaChapters(mangaId: number) {
  return useQuery({
    queryKey: mangaKeys.chapters(mangaId),
    queryFn: () => getChaptersForManga(mangaId),
    staleTime: Infinity,
  });
}

export function useLibrarySourceUrls(sourceId: string) {
  return useQuery<Set<string>>({
    queryKey: [...mangaKeys.library(), 'sourceUrls', sourceId],
    queryFn: () => getLibrarySourceUrls(sourceId),
  });
}

export function useLatestReadChapters(mangaIds: number[]) {
  return useQuery({
    queryKey: [...mangaKeys.library(), 'latestRead', ...mangaIds],
    queryFn: () => getLatestReadChapters(mangaIds),
    enabled: mangaIds.length > 0,
    staleTime: 0, // always refetch on tab switch so ribbons reflect latest reading
  });
}

export function useLibraryChapterCounts(mangaIds: number[]) {
  return useQuery<Record<number, ChapterCount>>({
    queryKey: mangaKeys.chapterCounts(),
    queryFn: () => getLibraryChapterCounts(mangaIds),
    enabled: mangaIds.length > 0,
    staleTime: 0,
  });
}

export function useContinueReading() {
  return useQuery({
    queryKey: [...mangaKeys.library(), 'continue'],
    queryFn: getContinueReading,
    staleTime: 0,
  });
}

export function useLastReadChapter(mangaId: number) {
  return useQuery({
    queryKey: [...mangaKeys.detail(mangaId), 'lastRead'],
    queryFn: () => getLastReadChapterForResume(mangaId),
    staleTime: 0,
  });
}

const updatesList = pagedOptions(mangaKeys.updates(), getLibraryUpdates, (entry) => entry.chapterId);

export function useLibraryUpdates() {
  return useInfiniteQuery(updatesList);
}

// ─── Mutations ────────────────────────────────────────────────────────────────

export function useFetchMangaDetails() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      mangaId,
      sourceId,
    }: {
      mangaId: number;
      sourceId: string;
    }) => {
      const details = await ExtensionBridge.getMangaDetails(sourceId, await getKnownManga(mangaId));
      await updateMangaDetails(mangaId, {
        title: details.title,
        author: details.author,
        artist: details.artist,
        description: details.description,
        status: details.status,
        thumbnailUrl: details.thumbnail_url,
        genre: details.genre,
        memo: details.memo,
      });
      return mangaId;
    },
    onSuccess: (mangaId) => {
      queryClient.invalidateQueries({ queryKey: mangaKeys.detail(mangaId) });
    },
  });
}

export function useFetchChapterList() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (manga: Parameters<typeof refreshChapters>[0]) => {
      await refreshChapters(manga);
      return manga.id;
    },
    onSuccess: (mangaId) => {
      queryClient.invalidateQueries({ queryKey: mangaKeys.chapters(mangaId) });
      queryClient.invalidateQueries({ queryKey: downloadKeys.all });
    },
  });
}

/** Checks the whole library now. */
export function useUpdateLibrary() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => updateLibrary(),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: mangaKeys.all });
      queryClient.invalidateQueries({ queryKey: downloadKeys.all });
    },
  });
}

export function useToggleLibrary() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      mangaId,
      inLibrary,
    }: {
      mangaId: number;
      inLibrary: boolean;
    }) => {
      await toggleMangaInLibrary(mangaId, inLibrary);
      return mangaId;
    },
    onSuccess: (mangaId) => {
      queryClient.invalidateQueries({ queryKey: mangaKeys.detail(mangaId) });
      queryClient.invalidateQueries({ queryKey: mangaKeys.library() });
    },
  });
}

/** Keeps history and progress, so adding the manga again carries on where it was. */
export function useRemoveFromLibrary() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ mangaIds, deleteDownloads }: { mangaIds: number[]; deleteDownloads: boolean }) => {
      for (const id of mangaIds) {
        if (deleteDownloads) await deleteMangaDownloads(id);
        await toggleMangaInLibrary(id, false);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: mangaKeys.all });
      queryClient.invalidateQueries({ queryKey: downloadKeys.all });
    },
  });
}

export function useToggleSmartDownloads() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      mangaId,
      enabled,
    }: {
      mangaId: number;
      enabled: boolean;
    }) => {
      await setMangaSmartDownloads(mangaId, enabled);
      return { mangaId };
    },
    onSuccess: ({ mangaId }) => {
      queryClient.invalidateQueries({ queryKey: mangaKeys.detail(mangaId) });
    },
  });
}

export function useBulkMarkRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      chapterIds,
      read,
      mangaId,
    }: {
      chapterIds: number[];
      read: boolean;
      mangaId: number;
    }) => {
      if (read) {
        await markChaptersRead(chapterIds);
        await bulkUpsertHistory(chapterIds, mangaId);
        await deleteReadDownloads();
      } else {
        await markChaptersUnread(chapterIds);
        await deleteHistoryForChapters(chapterIds);
      }
      return mangaId;
    },
    onSuccess: (mangaId) => {
      // Chapter list in manga detail
      queryClient.invalidateQueries({ queryKey: mangaKeys.chapters(mangaId) });
      // Manga detail page data
      queryClient.invalidateQueries({ queryKey: mangaKeys.detail(mangaId) });
      // Updates tab
      queryClient.invalidateQueries({ queryKey: mangaKeys.updates() });
      // Continue Reading FAB (useLastReadChapter key)
      queryClient.invalidateQueries({ queryKey: [...mangaKeys.detail(mangaId), 'lastRead'] });
      // Library ribbons — specifically invalidate latestRead queries
      queryClient.invalidateQueries({ queryKey: [...mangaKeys.library(), 'latestRead'], exact: false });
      // Library chapter counts (for progress bars)
      queryClient.invalidateQueries({ queryKey: mangaKeys.chapterCounts() });
      // History tab
      queryClient.invalidateQueries({ queryKey: historyKeys.all });
    },
  });
}

export function useUpdateLastRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      mangaId,
      chapterId,
      pageNumber,
    }: {
      mangaId: number;
      chapterId: number;
      pageNumber: number;
    }) => {
      await updateMangaLastRead(mangaId, chapterId, pageNumber);
      return mangaId;
    },
    onSuccess: (mangaId) => {
      // Invalidate the continue reading query
      queryClient.invalidateQueries({ queryKey: [...mangaKeys.detail(mangaId), 'lastRead'] });
    },
  });
}
