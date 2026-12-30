import { useCallback, useEffect, useRef } from 'react';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import ExtensionBridge from 'extension-bridge';
import { pageListOptions, useAdjacentChapters } from '@queries/reader';
import { mangaKeys } from '@queries/manga';
import { useSettingsStore } from '@stores/settingsStore';
import {
  saveReadingProgress,
  markChapterRead,
  upsertHistory,
} from '@db/queries/reader';
import { updateMangaLastRead } from '@db/queries/manga';
import { deleteReadDownloads } from '@/library/cleanUpDownloads';
import { readChapterIndex } from '@utils/downloadPaths';
import { Logger } from '@utils/logger';

const DEBOUNCE_MS = 2000;
const PREFETCH_NEXT_WITHIN = 3; // pages from the end
const NEXT_CHAPTER_PAGES = 3; // images of the next chapter to have ready

interface UseChapterNavigationParams {
  chapterId: number;
  mangaId: number;
  sourceId: string;
  currentPage: number;
  totalPages: number;
  /** Pages from here on are still loading. The next chapter waits for them. */
  pagesLoading: boolean;
}

export function useChapterNavigation({
  chapterId,
  mangaId,
  sourceId,
  currentPage,
  totalPages,
  pagesLoading,
}: UseChapterNavigationParams) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const anonymousMode = useSettingsStore((s) => s.anonymousMode);
  const debounceTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastSavedPage = useRef(-1);
  const pendingPage = useRef(-1);
  const markedRead = useRef<Promise<void>>(undefined);

  const { data: adjacent, isLoading } = useAdjacentChapters(
    mangaId,
    chapterId,
  );

  // Near the end, get the next chapter ready, unless it is downloaded.
  const nextId = adjacent?.next?.id;
  const nextStart = adjacent?.next?.lastPageRead ?? 0;
  const nearEnd = totalPages > 0 && currentPage >= totalPages - PREFETCH_NEXT_WITHIN;
  useEffect(() => {
    if (!nearEnd || !nextId || !sourceId) return;
    let cancelled = false;

    const preload = async () => {
      if (await readChapterIndex(mangaId, nextId).catch(() => null)) return;
      if (cancelled) return;
      const options = pageListOptions(sourceId, nextId);
      const pages = await queryClient.fetchQuery(options);
      if (pagesLoading) return;

      const start = Math.min(nextStart, Math.max(0, pages.length - 1));
      // One at a time, so the source is not asked for more than the reader needs right now.
      for (const page of pages.slice(start, start + NEXT_CHAPTER_PAGES)) {
        if (cancelled) return;
        let imageUrl = page.imageUrl;
        if (!imageUrl) {
          if (!page.url) continue;
          imageUrl = await ExtensionBridge.getImageUrl(sourceId, page.index, page.url);
          if (cancelled) return;
          // Kept with the page list, so the reader does not ask for it again.
          queryClient.setQueryData(
            options.queryKey,
            (list) => list?.map((p) => (p.index === page.index ? { ...p, imageUrl } : p)),
            { updatedAt: queryClient.getQueryState(options.queryKey)?.dataUpdatedAt },
          );
        }
        await ExtensionBridge.getPageImage(sourceId, { index: page.index, url: page.url, imageUrl });
      }
    };

    // What fails here is tried again, and reported, when the chapter is opened.
    preload().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [nearEnd, pagesLoading, nextId, nextStart, sourceId, mangaId, queryClient]);

  // Record history on mount (guard against mangaId=0 before chapter data loads)
  useEffect(() => {
    if (mangaId > 0 && !anonymousMode) {
      upsertHistory(chapterId, mangaId).catch(() => {});
    }
  }, [chapterId, mangaId, anonymousMode]);

  // Flush pending progress on unmount
  useEffect(() => {
    return () => {
      clearTimeout(debounceTimer.current);
      if (!anonymousMode && pendingPage.current >= 0 && pendingPage.current !== lastSavedPage.current) {
        saveReadingProgress(chapterId, pendingPage.current).catch(() => {});
        updateMangaLastRead(mangaId, chapterId, pendingPage.current)
          .then(() => {
            queryClient.invalidateQueries({ queryKey: [...mangaKeys.detail(mangaId), 'lastRead'] });
          })
          .catch(() => {});
      }
    };
    // chapterId is stable per mount (from route params)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anonymousMode, chapterId, mangaId, queryClient]);

  const saveProgress = useCallback(
    (pageIndex: number) => {
      pendingPage.current = pageIndex;
      clearTimeout(debounceTimer.current);
      debounceTimer.current = setTimeout(() => {
        if (!anonymousMode && pageIndex !== lastSavedPage.current) {
          lastSavedPage.current = pageIndex;
          saveReadingProgress(chapterId, pageIndex).catch(() => {});
          updateMangaLastRead(mangaId, chapterId, pageIndex)
            .then(() => {
              queryClient.invalidateQueries({ queryKey: [...mangaKeys.detail(mangaId), 'lastRead'] });
            })
            .catch(() => {});
        }
      }, DEBOUNCE_MS);
    },
    [chapterId, mangaId, anonymousMode, queryClient],
  );

  // Only after leaving the chapter: until then its pages are still on screen.
  useEffect(
    () => () => {
      markedRead.current?.then(deleteReadDownloads).catch((e) => Logger.error('Reader', 'Cleaning up failed:', e));
      markedRead.current = undefined;
    },
    [chapterId],
  );

  // Auto mark-read when reaching last page
  const handlePageChange = useCallback(
    (pageIndex: number) => {
      saveProgress(pageIndex);

      if (totalPages > 0 && pageIndex >= totalPages - 1) {
        if (!anonymousMode) markedRead.current = markChapterRead(chapterId);
      }
    },
    [saveProgress, totalPages, chapterId, anonymousMode],
  );

  const navigateToChapter = useCallback(
    (targetChapterId: number) => {
      // Flush any pending progress save
      clearTimeout(debounceTimer.current);
      if (lastSavedPage.current >= 0) {
        saveReadingProgress(chapterId, lastSavedPage.current).catch(() => {});
        updateMangaLastRead(mangaId, chapterId, lastSavedPage.current)
          .then(() => {
            queryClient.invalidateQueries({ queryKey: [...mangaKeys.detail(mangaId), 'lastRead'] });
          })
          .catch(() => {});
      }

      router.replace(`/manga/${mangaId}/reader/${targetChapterId}`);
    },
    [router, mangaId, chapterId, queryClient],
  );

  return {
    prevChapter: adjacent?.prev ?? null,
    nextChapter: adjacent?.next ?? null,
    navigateToChapter,
    handlePageChange,
    isLoading,
  };
}
