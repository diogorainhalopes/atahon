import { deleteDownloadEntry, getReadDownloads, type ReadDownload } from '@db/queries/downloads';
import { downloadKeys } from '@queries/downloads';
import { mangaKeys } from '@queries/manga';
import { useReaderStore } from '@stores/readerStore';
import { useSettingsStore } from '@stores/settingsStore';
import { deleteChapterFiles, downloadedBytes } from '@utils/downloadPaths';
import { Logger } from '@utils/logger';
import { queryClient } from '@utils/queryClient';

export const GB = 1024 ** 3;

/** Whether the storage limit may delete this chapter. */
export const canMakeRoom = (item: ReadDownload) => item.finished || item.readLongAgo;

/** Deletes chapters that were finished, if the setting or the manga's smart downloads ask for it. */
export async function deleteReadDownloads(): Promise<void> {
  // At startup the saved settings may not be there yet.
  if (!useSettingsStore.persist.hasHydrated()) await useSettingsStore.persist.rehydrate();
  const { deleteAfterReading } = useSettingsStore.getState();
  for (const item of await getReadDownloads()) {
    if (item.finished && (deleteAfterReading || item.smartDownloads)) await deleteUnlessOpen(item);
  }
}

/**
 * Deletes the oldest read chapters until downloads fit the limit. Unread chapters are never
 * deleted, so downloads can stay above it.
 */
export async function keepWithinLimit(): Promise<void> {
  const limit = useSettingsStore.getState().downloadLimitGb * GB;
  if (limit === 0) return;
  let used = await downloadedBytes();
  if (used <= limit) return;
  for (const item of await getReadDownloads()) {
    if (!canMakeRoom(item)) continue;
    const size = await downloadedBytes(item.mangaId, item.chapterId);
    if (await deleteUnlessOpen(item)) used -= size;
    if (used <= limit) return;
  }
}

async function deleteUnlessOpen({ chapterId, mangaId }: ReadDownload): Promise<boolean> {
  if (useReaderStore.getState().chapterId === chapterId) return false;
  await deleteChapterFiles(mangaId, chapterId);
  await deleteDownloadEntry(chapterId);
  Logger.info('CleanUp', `Deleted read chapter ${chapterId}`);
  queryClient.invalidateQueries({ queryKey: mangaKeys.chapters(mangaId) });
  queryClient.invalidateQueries({ queryKey: downloadKeys.all });
  return true;
}
