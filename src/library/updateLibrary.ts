import ExtensionBridge from 'extension-bridge';
import { getLibraryManga, markMangaFailing, type LibraryManga } from '@db/queries/manga';
import type { Chapter } from '@db/schema';
import { online } from '@utils/downloadNetwork';
import { Logger } from '@utils/logger';
import { refreshChapters } from './refreshChapters';

const SOURCES_AT_ONCE = 4;
/** A source that fails this often in a row is down; asking for the rest only wastes time. */
const GIVE_UP_AFTER = 3;

export interface LibraryUpdate {
  news: { manga: LibraryManga; chapters: Chapter[] }[];
  failedSources: number;
}

let running: Promise<LibraryUpdate> | null = null;

/** Checks the library for new chapters. `olderThan` skips manga checked since that Unix time. */
export function updateLibrary(olderThan = Infinity): Promise<LibraryUpdate> {
  running ??= run(olderThan).finally(() => {
    running = null;
  });
  return running;
}

async function run(olderThan: number): Promise<LibraryUpdate> {
  const due = (await getLibraryManga())
    .filter((m) => (m.lastUpdatedAt ?? 0) < olderThan)
    // Android may stop a long check. The next one then starts with what was left.
    .sort((a, b) => (a.lastUpdatedAt ?? 0) - (b.lastUpdatedAt ?? 0));
  const result: LibraryUpdate = { news: [], failedSources: 0 };
  if (due.length === 0) return result;

  const extensions = await ExtensionBridge.getInstalledExtensions();
  const installed = new Set(extensions.flatMap((e) => e.sources.map((s) => s.id)));

  const bySource = new Map<string, LibraryManga[]>();
  for (const m of due) {
    if (!installed.has(m.sourceId)) continue;
    bySource.set(m.sourceId, [...(bySource.get(m.sourceId) ?? []), m]);
  }

  const queue = [...bySource.values()];
  const work = async () => {
    for (let mangas = queue.shift(); mangas; mangas = queue.shift()) await updateSource(mangas, result);
  };
  await Promise.all(Array.from({ length: SOURCES_AT_ONCE }, work));
  return result;
}

async function updateSource(mangas: LibraryManga[], result: LibraryUpdate): Promise<void> {
  let failures = 0;
  const failed: LibraryManga[] = [];
  let worked = false;
  for (const manga of mangas) {
    try {
      const chapters = await refreshChapters(manga);
      failures = 0;
      worked = true;
      // The first list of a manga is not news.
      if (manga.lastUpdatedAt && chapters.length > 0) result.news.push({ manga, chapters });
    } catch (e) {
      failed.push(manga);
      Logger.warn('LibraryUpdate', `Could not check manga ${manga.id}:`, e);
      if (++failures === GIVE_UP_AFTER) break;
    }
  }
  if (failed.length === 0) return;
  result.failedSources++;
  // Without a connection, nothing is known about the source. When none of its manga worked, the
  // ones that were not tried are in the same trouble.
  if (await online()) await markMangaFailing((worked ? failed : mangas).map((m) => m.id));
}

export function describeUpdate({ news, failedSources }: LibraryUpdate): string {
  const total = news.reduce((sum, { chapters }) => sum + chapters.length, 0);
  const found = total === 0 ? 'No new chapters' : total === 1 ? '1 new chapter' : `${total} new chapters`;
  if (failedSources === 0) return found;
  return `${found}. ${failedSources} ${failedSources === 1 ? 'source' : 'sources'} could not be fully checked`;
}
