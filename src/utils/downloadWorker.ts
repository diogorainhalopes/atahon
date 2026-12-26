import { Dimensions, PixelRatio } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import ExtensionBridge from 'extension-bridge';
import { Logger } from '@utils/logger';
import { useDownloadStore } from '@stores/downloadStore';
import { useSettingsStore } from '@stores/settingsStore';
import { updateDownloadProgress, markDownloadComplete, markDownloadError } from '@db/queries/downloads';
import { getKnownChapter } from '@db/queries/reader';
import { chapterDir, indexPath, pagePath, PageIndex } from '@utils/downloadPaths';
import { downloadsAllowed, whenDownloadsAllowed } from '@utils/downloadNetwork';
import { queryClient } from '@utils/queryClient';
import { mangaKeys } from '@queries/manga';
import { downloadKeys } from '@queries/downloads';
import { keepWithinLimit } from '@/library/cleanUpDownloads';

// In pixels, so a page still fills the screen sharply.
const SCREEN_WIDTH_PX = Math.round(PixelRatio.getPixelSizeForLayoutSize(Dimensions.get('window').width));

const MODULE = 'DownloadWorker';

class DownloadCancelledError extends Error {
  constructor(chapterId: number) {
    super(`Download cancelled for chapter ${chapterId}`);
    this.name = 'DownloadCancelledError';
  }
}

class WaitingForWifiError extends Error {}

async function throwIfNoWifi(): Promise<void> {
  if (!(await downloadsAllowed())) throw new WaitingForWifiError();
}

function throwIfCancelled(chapterId: number): void {
  if (useDownloadStore.getState().cancelledChapterIds.has(chapterId)) {
    throw new DownloadCancelledError(chapterId);
  }
}

let isWorkerRunning = false;
let activeJobsCount = 0;
let workerTotalCount = 0;
let workerCompletedCount = 0;

export async function startWorker(): Promise<void> {
  if (isWorkerRunning) return;
  if (!(await downloadsAllowed())) return waitForWifi();
  const store = useDownloadStore.getState();
  if (!isWorkerRunning) {
    isWorkerRunning = true;
    workerTotalCount = store.queue.length;
    workerCompletedCount = 0;
    store.setRunning(true);
    Logger.info(MODULE, '🚀 Worker STARTED');
    Logger.info(MODULE, `Queue has ${store.queue.length} items`);
    ExtensionBridge.startDownloadService(workerTotalCount);
    pump();
  } else {
    Logger.debug(MODULE, '⚠️ Worker already running');
  }
}

/** Leaves the queue as it is and carries on once Wi-Fi is back. */
function waitForWifi(): void {
  const store = useDownloadStore.getState();
  isWorkerRunning = false;
  store.setRunning(false);
  if (!store.queue.some((item) => item.status === 'queued' || item.status === 'downloading')) return;
  store.setWaitingForWifi(true);
  Logger.info(MODULE, 'Waiting for Wi-Fi');
  whenDownloadsAllowed(() => {
    useDownloadStore.getState().setWaitingForWifi(false);
    startWorker();
  });
}

export function stopWorker(): void {
  isWorkerRunning = false;
  useDownloadStore.getState().setRunning(false);
  Logger.debug(MODULE, 'Worker stopped');
}

export function isWorkerActive(): boolean {
  return isWorkerRunning;
}

/**
 * Main pump loop: grabs items from queue and launches downloads.
 * Respects concurrentDownloads limit.
 */
function pump(): void {
  Logger.debug(MODULE, `pump() called. Worker running: ${isWorkerRunning}, Active jobs: ${activeJobsCount}`);

  if (!isWorkerRunning) {
    Logger.debug(MODULE, '⚠️ Worker stopped, pump exiting');
    return;
  }

  const concurrentLimit = useSettingsStore.getState().concurrentDownloads ?? 3;
  Logger.debug(MODULE, `Concurrent limit: ${concurrentLimit}, Active: ${activeJobsCount}`);

  // Try to launch jobs up to the concurrent limit
  while (activeJobsCount < concurrentLimit) {
    // Get the queue and find next queued item
    const store = useDownloadStore.getState();
    Logger.debug(MODULE, `Searching queue (${store.queue.length} items) for queued chapter...`);

    const queuedItem = store.queue.find((item) => {
      Logger.debug(MODULE, `  - Chapter ${item.chapterId}: status=${item.status}`);
      return item.status === 'queued';
    });

    if (!queuedItem) {
      Logger.info(MODULE, '📭 Queue empty, worker idle');
      if (activeJobsCount === 0) {
        isWorkerRunning = false;
        store.setRunning(false);
        Logger.info(MODULE, '✋ Worker stopped (queue empty, no active jobs)');
        ExtensionBridge.stopDownloadService();
      }
      return;
    }

    // Launch the download (async, non-blocking)
    activeJobsCount++;
    Logger.info(MODULE, `▶️ Launching download for chapter ${queuedItem.chapterId} (${activeJobsCount}/${concurrentLimit} slots)`);

    downloadChapter(queuedItem)
      .catch((e) => {
        Logger.error(MODULE, `❌ Download failed for chapter ${queuedItem.chapterId}:`, e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        activeJobsCount--;
        if (!isWorkerRunning && activeJobsCount === 0) ExtensionBridge.stopDownloadService();
        Logger.debug(MODULE, `✅ Chapter ${queuedItem.chapterId} completed. Active jobs: ${activeJobsCount}`);
        // Try to pick up the next item after this one completes
        if (isWorkerRunning) {
          pump();
        }
      });
  }
}

/**
 * Download a single chapter: fetch pages, write files, update DB.
 */
async function downloadChapter(item: ReturnType<typeof useDownloadStore.getState>['queue'][0]): Promise<void> {
  const { chapterId, mangaId, sourceId, chapterUrl } = item;

  try {
    Logger.info(MODULE, `🔵 [Chapter ${chapterId}] Download starting...`);
    Logger.info(MODULE, `   - Manga ID: ${mangaId}`);
    Logger.info(MODULE, `   - Source ID: ${sourceId}`);
    Logger.info(MODULE, `   - Chapter URL: ${chapterUrl}`);

    // Step 1: Update status to downloading
    throwIfCancelled(chapterId);
    // Before anything async, or pump() would start this chapter again.
    useDownloadStore.getState().updateStatus(chapterId, 'downloading');
    await throwIfNoWifi();
    await updateDownloadProgress(chapterId, 0, 1); // 1 = downloading

    // Step 2: Fetch page list from extension
    Logger.info(MODULE, `🔵 [Chapter ${chapterId}] Fetching page list...`);
    const pages = await ExtensionBridge.getPageList(sourceId, await getKnownChapter(chapterId));
    throwIfCancelled(chapterId);
    Logger.info(MODULE, `🔵 [Chapter ${chapterId}] Got ${pages.length} pages`);
    if (pages.length === 0) {
      throw new Error('No pages returned from extension');
    }

    // Step 3: Read compression settings
    const { compressDownloads, downloadQuality } = useSettingsStore.getState();
    const ext = compressDownloads ? 'webp' : 'jpg';
    const quality = compressDownloads ? downloadQuality : 0;
    const maxWidth = compressDownloads ? SCREEN_WIDTH_PX : 0;

    // Step 4: Create chapter directory
    const dir = chapterDir(mangaId, chapterId);
    Logger.debug(MODULE, `Creating directory: ${dir}`);
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });

    // Step 5: Download pages
    const pageIndex: PageIndex = {
      chapterId,
      pageCount: pages.length,
      pages: [],
    };

    // Batch download up to 3 pages concurrently
    const BATCH_SIZE = 3;
    for (let i = 0; i < pages.length; i += BATCH_SIZE) {
      throwIfCancelled(chapterId);
      await throwIfNoWifi();
      const batch = pages.slice(i, i + BATCH_SIZE);

      // Resolve image URLs in parallel
      const resolvedUrls = await Promise.all(
        batch.map(async (page) => {
          let imageUrl = page.imageUrl;
          if (!imageUrl && page.url) {
            try {
              imageUrl = await ExtensionBridge.getImageUrl(sourceId, page.index, page.url);
            } catch (e) {
              Logger.warn(MODULE, `Failed to resolve image URL for page ${page.index}:`, e);
              throw new Error(`Failed to resolve page ${page.index}`);
            }
          }
          return { page, imageUrl };
        }),
      );

      // Download images in parallel
      await Promise.all(
        resolvedUrls.map(async ({ page, imageUrl }) => {
          throwIfCancelled(chapterId);
          // Check if download was cancelled (directory deleted)
          const dirExists = await FileSystem.getInfoAsync(chapterDir(mangaId, chapterId));
          if (!dirExists.exists) {
            throw new Error(`Download cancelled: chapter directory was deleted`);
          }

          if (!imageUrl) {
            throw new Error(`No image URL for page ${page.index}`);
          }

          const filename = `${page.index}.${ext}`;
          const filepath = pagePath(mangaId, chapterId, page.index, ext);

          try {
            Logger.debug(MODULE, `Downloading page ${page.index}/${pages.length} to ${filename}`);
            await ExtensionBridge.downloadPage(
              sourceId,
              { index: page.index, url: page.url, imageUrl },
              filepath,
              quality,
              maxWidth,
            );
          } catch (e) {
            Logger.error(MODULE, `Failed to download page ${page.index}:`, e);
            throw e;
          }
        }),
      );

      // Update progress after each batch
      const progress = Math.min((i + batch.length) / pages.length, 1);
      useDownloadStore.getState().updateProgress(chapterId, progress);
      await updateDownloadProgress(chapterId, progress, 1); // 1 = downloading

      Logger.debug(MODULE, `Progress: ${Math.round(progress * 100)}%`);
    }

    // Step 6: Write pages.json (completion sentinel)
    Logger.debug(MODULE, `Writing pages.json for chapter ${chapterId}`);
    pageIndex.pages = pages.map((p) => ({
      index: p.index,
      filename: `${p.index}.${ext}`,
      url: p.url,
    }));
    // Store compression metadata
    pageIndex.isCompressed = compressDownloads;
    pageIndex.quality = compressDownloads ? downloadQuality : undefined;
    Logger.debug(MODULE, `pages.json content: ${JSON.stringify(pageIndex)}`);

    // Check if chapter directory still exists (may have been deleted during download)
    const dirExists = await FileSystem.getInfoAsync(chapterDir(mangaId, chapterId));
    if (!dirExists.exists) {
      throw new Error('Chapter directory was deleted during download');
    }

    await FileSystem.writeAsStringAsync(indexPath(mangaId, chapterId), JSON.stringify(pageIndex));

    // Step 7: Mark as complete in DB
    Logger.debug(MODULE, `Marking chapter ${chapterId} as complete`);
    await markDownloadComplete(chapterId);

    // Invalidate chapters query cache so UI reflects the completion
    queryClient.invalidateQueries({ queryKey: mangaKeys.chapters(item.mangaId) });
    queryClient.invalidateQueries({ queryKey: downloadKeys.all });

    // Step 8: Update store
    useDownloadStore.getState().updateStatus(chapterId, 'completed');
    keepWithinLimit().catch((e) => Logger.error(MODULE, 'Making room failed:', e));

    Logger.info(MODULE, `✓ Downloaded chapter ${chapterId}`);
  } catch (e) {
    const wasCancelled =
      e instanceof DownloadCancelledError ||
      useDownloadStore.getState().cancelledChapterIds.has(chapterId);

    if (wasCancelled) {
      Logger.info(MODULE, `🛑 [Chapter ${chapterId}] Download cancelled`);
      useDownloadStore.getState().clearCancelled(chapterId);
      // The cancel mutation owns DB cleanup and store removal — nothing else to do.
      return;
    }

    // Losing Wi-Fi also fails the page that was on its way.
    if (e instanceof WaitingForWifiError || !(await downloadsAllowed())) {
      await updateDownloadProgress(chapterId, 0, 0); // 0 = queued
      useDownloadStore.getState().updateStatus(chapterId, 'queued');
      waitForWifi();
      return;
    }

    const errorMessage = e instanceof Error ? e.message : String(e);
    Logger.error(MODULE, `✗ Failed to download chapter ${chapterId}:`, errorMessage);

    // Mark as error in DB and store
    await markDownloadError(chapterId, errorMessage);

    // Invalidate chapters query cache so UI reflects the error
    queryClient.invalidateQueries({ queryKey: mangaKeys.chapters(item.mangaId) });
    queryClient.invalidateQueries({ queryKey: downloadKeys.all });

    useDownloadStore.getState().updateStatus(chapterId, 'error', errorMessage);
  } finally {
    workerCompletedCount++;
    ExtensionBridge.updateDownloadNotification(
      workerCompletedCount,
      workerTotalCount,
      item.chapterName,
    );
  }
}
