import { queryOptions, useQuery } from '@tanstack/react-query';
import ExtensionBridge from 'extension-bridge';
import type { Page } from '@/types/extensions';
import type { ReaderChapter } from '@reader/types';
import {
  getChapterById,
  getKnownChapter,
  getMangaById,
  getAdjacentChapters,
} from '@db/queries/reader';

export const readerKeys = {
  all: ['reader'] as const,
  chapter: (id: number) => [...readerKeys.all, 'chapter', id] as const,
  pages: (chapterId: number) => [...readerKeys.all, 'pages', chapterId] as const,
  adjacent: (mangaId: number, chapterId: number) =>
    [...readerKeys.all, 'adjacent', mangaId, chapterId] as const,
};

export function useChapterData(chapterId: number) {
  return useQuery<ReaderChapter | null>({
    queryKey: readerKeys.chapter(chapterId),
    queryFn: async () => {
      const ch = await getChapterById(chapterId);
      if (!ch) return null;

      const m = await getMangaById(ch.mangaId);
      if (!m) return null;

      return {
        id: ch.id,
        mangaId: ch.mangaId,
        sourceId: m.sourceId,
        sourceUrl: ch.sourceUrl,
        name: ch.name,
        chapterNumber: ch.chapterNumber,
        lastPageRead: ch.lastPageRead,
        read: ch.read,
      };
    },
    staleTime: Infinity, // the page to open must not move while reading
    gcTime: 0, // but reopening the chapter reads the saved page again
  });
}

export function pageListOptions(sourceId: string, chapterId: number) {
  return queryOptions<Page[]>({
    queryKey: readerKeys.pages(chapterId),
    queryFn: async () => ExtensionBridge.getPageList(sourceId, await getKnownChapter(chapterId)),
    staleTime: 30 * 60_000, // pages don't change often
  });
}

export function usePageList(
  sourceId: string,
  chapterId: number,
  enabled: boolean,
) {
  return useQuery({ ...pageListOptions(sourceId, chapterId), enabled: enabled && !!sourceId });
}

export function useAdjacentChapters(
  mangaId: number,
  chapterId: number,
) {
  return useQuery({
    queryKey: readerKeys.adjacent(mangaId, chapterId),
    queryFn: () => getAdjacentChapters(mangaId, chapterId),
    enabled: mangaId > 0,
    staleTime: 0, // a refresh may have added the next chapter
  });
}
