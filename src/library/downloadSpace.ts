import { getDownloaded, getReadDownloads } from '@db/queries/downloads';
import { useDownloadStore } from '@stores/downloadStore';
import { useSettingsStore } from '@stores/settingsStore';
import { downloadedBytes } from '@utils/downloadPaths';
import { canMakeRoom, GB } from './cleanUpDownloads';

const MB = 1024 ** 2;
/** Enough chapters for a fair average, without measuring hundreds of folders. */
const SAMPLE = 10;
/** Before anything was downloaded there is nothing to measure. */
const GUESS = { compressed: 15 * MB, original: 40 * MB };

export interface Wanted {
  chapterId: number;
  mangaId: number;
}

export interface OverLimit {
  /** What downloads may take up when all of them are done, before anything is deleted. */
  expected: number;
  limit: number;
  /** Whether chapters that were read will be deleted to make room. */
  deletesRead: boolean;
}

async function averageSize(mangaId?: number): Promise<number | null> {
  const sizes = await Promise.all(
    (await getDownloaded(SAMPLE, mangaId)).map((ch) => downloadedBytes(ch.mangaId, ch.chapterId)),
  );
  const found = sizes.filter((size) => size > 0);
  return found.length > 0 ? found.reduce((sum, size) => sum + size, 0) / found.length : null;
}

/** Null when these chapters should fit, together with what is still in the queue. */
export async function checkSpace(wanted: Wanted[]): Promise<OverLimit | null> {
  const { downloadLimitGb, compressDownloads } = useSettingsStore.getState();
  const limit = downloadLimitGb * GB;
  if (limit === 0 || wanted.length === 0) return null;

  // How many chapters each manga still has to download. One that is under way counts for the rest of it.
  const left = new Map<number, number>();
  const add = (mangaId: number, part: number) => left.set(mangaId, (left.get(mangaId) ?? 0) + part);
  const waiting = useDownloadStore.getState().queue.filter((q) => q.status === 'queued' || q.status === 'downloading');
  for (const item of waiting) add(item.mangaId, 1 - item.progress);
  const inQueue = new Set(waiting.map((q) => q.chapterId));
  for (const ch of wanted) if (!inQueue.has(ch.chapterId)) add(ch.mangaId, 1);

  const usual = (await averageSize()) ?? (compressDownloads ? GUESS.compressed : GUESS.original);
  let expected = await downloadedBytes();
  for (const [mangaId, chapters] of left) expected += chapters * ((await averageSize(mangaId)) ?? usual);

  if (expected <= limit) return null;
  return { expected, limit, deletesRead: (await getReadDownloads()).some(canMakeRoom) };
}
