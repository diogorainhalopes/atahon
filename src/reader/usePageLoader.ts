import { useCallback, useEffect, useRef, useState } from 'react';
import * as Network from 'expo-network';
import ExtensionBridge from 'extension-bridge';
import type { Page } from '@/types/extensions';
import type { ReaderPage } from './types';
import { usePageList } from '@queries/reader';
import { readChapterIndex, chapterDir } from '@utils/downloadPaths';

export function usePageLoader(
  sourceId: string,
  chapterId: number,
  currentPage: number,
  preloadCount: number,
  mangaId?: number,
) {
  const [isLocallyLoaded, setIsLocallyLoaded] = useState(false);
  const [enableNetworkQuery, setEnableNetworkQuery] = useState(false);
  const [isOfflineChecking, setIsOfflineChecking] = useState(!!(mangaId && chapterId));

  const { data: rawPages, isLoading, error, refetch } = usePageList(sourceId, chapterId, enableNetworkQuery);

  const pagesRef = useRef<Map<number, ReaderPage>>(new Map());
  const [renderKey, setRenderKey] = useState(0);
  const resolvingRef = useRef<Set<number>>(new Set());

  // Check for offline (locally downloaded) chapter on chapter change
  useEffect(() => {
    if (!mangaId || !chapterId) {
      setEnableNetworkQuery(true);
      setIsLocallyLoaded(false);
      setIsOfflineChecking(false);
      return;
    }

    let isMounted = true;

    const checkOffline = async () => {
      try {
        // Try to read the pages.json directly (single filesystem call)
        const index = await readChapterIndex(mangaId, chapterId);
        if (!isMounted) return;

        if (index) {
          // Load from local storage
          const map = new Map<number, ReaderPage>();
          const chapDir = chapterDir(mangaId, chapterId);

          // The actual filename from pages.json, to preserve the extension (jpg or webp)
          const files = index.pages.map((page) => `${chapDir}${page.filename}`);
          // Without sizes the pages still show; their height is then found while they load.
          const sizes = await ExtensionBridge.getImageSizes(files).catch(() => []);
          if (!isMounted) return;

          for (const [i, page] of index.pages.entries()) {
            map.set(page.index, {
              index: page.index,
              url: page.url, // Preserve original URL for network fallback if local load fails
              imageUrl: files[i],
              width: sizes[i]?.[0],
              height: sizes[i]?.[1],
              state: 'ready',
            });
          }
          pagesRef.current = map;
          setIsLocallyLoaded(true);
          setEnableNetworkQuery(false);

          setRenderKey((k) => k + 1);
        } else {
          // Not downloaded locally, enable network query
          setIsLocallyLoaded(false);
          setEnableNetworkQuery(true);
        }
      } catch (e) {
        // Error reading index, fall back to network
        if (isMounted) {
          setIsLocallyLoaded(false);
          setEnableNetworkQuery(true);
        }
      } finally {
        if (isMounted) {
          setIsOfflineChecking(false);
        }
      }
    };

    checkOffline();

    return () => {
      isMounted = false;
    };
  }, [mangaId, chapterId]);

  // Check if we should show offline error
  const [isOnline, setIsOnline] = useState(true);
  useEffect(() => {
    let isMounted = true;

    const checkOnline = async () => {
      const state = await Network.getNetworkStateAsync();
      if (isMounted) {
        setIsOnline(state.isConnected ?? false);
      }
    };

    checkOnline();
  }, []);

  // Improve error message when offline
  let errorToReturn = error as Error | null;
  if (
    !isOnline &&
    !isLocallyLoaded &&
    error &&
    (error.message.includes('Unable to resolve host') ||
      error.message.includes('network') ||
      error.message.includes('Network'))
  ) {
    errorToReturn = new Error(
      'Offline mode - Cannot fetch chapters that are not downloaded'
    );
  }

  // Clear state when chapter changes
  useEffect(() => {
    if (isLocallyLoaded) {
      // Don't clear local pages when switching chapters
      return;
    }
    pagesRef.current = new Map();
    resolvingRef.current.clear();
    setRenderKey((k) => k + 1);
  }, [chapterId, isLocallyLoaded]);

  // Initialize page map when raw pages arrive (skip if loaded locally)
  useEffect(() => {
    if (!rawPages || isLocallyLoaded) return;

    const map = new Map<number, ReaderPage>();
    for (const p of rawPages) {
      const existing = pagesRef.current.get(p.index);
      if (existing && existing.state === 'ready') {
        map.set(p.index, existing);
      } else {
        map.set(p.index, {
          index: p.index,
          url: p.url,
          state: 'queue',
        });
      }
    }
    pagesRef.current = map;
    resolvingRef.current.clear();
    setRenderKey((k) => k + 1);
  }, [rawPages, isLocallyLoaded]);

  // Resolve URLs and prefetch when currentPage changes
  useEffect(() => {
    // Reopening a chapter finds its page list in the cache before the database has said which source it is from.
    if (!sourceId || !rawPages || rawPages.length === 0) return;

    const start = Math.max(0, currentPage);
    const end = Math.min(rawPages.length - 1, currentPage + preloadCount);

    // Also resolve 1 page behind for back-swiping
    const behindStart = Math.max(0, currentPage - 1);

    const toResolve: number[] = [];
    for (let i = behindStart; i <= end; i++) {
      const page = pagesRef.current.get(i);
      if (page && page.state === 'queue' && !resolvingRef.current.has(i)) {
        toResolve.push(i);
      }
    }

    if (toResolve.length === 0) return;

    // Resolve current page first, then the rest
    const sorted = toResolve.sort((a, b) => {
      if (a === currentPage) return -1;
      if (b === currentPage) return 1;
      return a - b;
    });

    for (const idx of sorted) {
      resolvePageUrl(idx);
    }
  }, [sourceId, currentPage, rawPages, preloadCount]);

  async function resolvePageUrl(index: number, refresh = false) {
    const page = pagesRef.current.get(index);
    if (!page || page.state === 'ready' || resolvingRef.current.has(index)) return;

    resolvingRef.current.add(index);

    // Opening another chapter replaces the map; a late result must not end up in it.
    const map = pagesRef.current;

    // Update state to loading
    map.set(index, { ...page, state: 'loading' });
    setRenderKey((k) => k + 1);

    try {
      // `rawPages` holds the source's address; `page.imageUrl` is the local copy once loaded.
      let remoteUrl = rawPages?.[index]?.imageUrl;

      if (!remoteUrl && page.url) {
        remoteUrl = await ExtensionBridge.getImageUrl(sourceId, index, page.url);
      }

      if (!remoteUrl) {
        throw new Error('No image URL available');
      }

      const { uri, width, height } = await ExtensionBridge.getPageImage(
        sourceId,
        { index, url: page.url, imageUrl: remoteUrl },
        refresh,
      );

      map.set(index, {
        ...page,
        imageUrl: uri,
        width,
        height,
        state: 'ready',
      });
    } catch (e) {
      map.set(index, {
        ...page,
        state: 'error',
        error: e instanceof Error ? e.message : 'Failed to load page',
      });
    } finally {
      if (pagesRef.current === map) {
        resolvingRef.current.delete(index);
        setRenderKey((k) => k + 1);
      }
    }
  }

  const markPageError = useCallback((index: number) => {
    const page = pagesRef.current.get(index);
    if (!page) return;
    // Clear imageUrl so retry goes to network, mark as error
    pagesRef.current.set(index, {
      ...page,
      imageUrl: undefined,
      state: 'error',
      error: 'Image failed to load. Retry to fetch from network.',
    });
    resolvingRef.current.delete(index);
    setRenderKey((k) => k + 1);
  }, []);

  const retryPage = useCallback((index: number) => {
    const page = pagesRef.current.get(index);
    if (!page) return;
    pagesRef.current.set(index, { ...page, state: 'queue', error: undefined });
    resolvingRef.current.delete(index);
    setRenderKey((k) => k + 1);
    resolvePageUrl(index, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- resolvePageUrl changes with rawPages
  }, [sourceId, rawPages]);

  // Build pages array from map for consumers
  // If loaded locally, use the map size; otherwise use rawPages length
  const totalPages = isLocallyLoaded
    ? pagesRef.current.size
    : (rawPages?.length ?? 0);
  const pages: ReaderPage[] = [];
  for (let i = 0; i < totalPages; i++) {
    pages.push(pagesRef.current.get(i) ?? { index: i, state: 'queue' });
  }

  return {
    reload: refetch,
    pages,
    totalPages,
    isLoading,
    error: errorToReturn,
    retryPage,
    markPageError,
    isOfflineChecking,
  };
}
