import { AppState } from 'react-native';
import ExtensionBridge from 'extension-bridge';
import { bulkEnqueueChapters } from '@db/queries/downloads';
import { hasChapters, markMangaChecked, upsertChaptersFromSource } from '@db/queries/manga';
import { getKnownManga } from '@db/queries/reader';
import type { Chapter, Manga } from '@db/schema';
import { useDownloadStore } from '@stores/downloadStore';
import { startWorker } from '@utils/downloadWorker';

type Refreshable = Pick<Manga, 'id' | 'sourceId' | 'title' | 'smartDownloads'>;

/** Asks the source for the chapters, saves them, and returns the ones that were not known. */
export async function refreshChapters(manga: Refreshable): Promise<Chapter[]> {
  const chapters = await ExtensionBridge.getChapterList(manga.sourceId, await getKnownManga(manga.id));
  // A site that changed its pages often answers with an empty list instead of an error.
  if (chapters.length === 0 && (await hasChapters(manga.id))) throw new Error('The source no longer lists any chapters.');
  const added = await upsertChaptersFromSource(manga.id, chapters);
  await markMangaChecked(manga.id);
  if (manga.smartDownloads && added.length > 0) await downloadChapters(manga, added);
  return added;
}

async function downloadChapters(manga: Refreshable, chapters: Chapter[]): Promise<void> {
  await bulkEnqueueChapters(chapters.map((ch) => ({ chapterId: ch.id, mangaId: manga.id })));
  for (const ch of chapters) {
    useDownloadStore.getState().enqueue({
      id: ch.id,
      chapterId: ch.id,
      mangaId: manga.id,
      mangaTitle: manga.title,
      chapterName: ch.name,
      sourceId: manga.sourceId,
      chapterUrl: ch.sourceUrl,
    });
  }
  // Android does not let an app in the background start the download service. The queue is
  // picked up when the app is opened.
  if (AppState.currentState === 'active') startWorker();
}
