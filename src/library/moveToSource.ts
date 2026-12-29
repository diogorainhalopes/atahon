import { markMangaChecked, saveFromSource, upsertChaptersFromSource } from '@db/queries/manga';
import { moveManga } from '@db/queries/moveManga';
import { cancelMangaDownloads, deleteMangaDownloads } from '@queries/downloads';
import type { SChapter, SManga } from '@/types/extensions';

export interface Move {
  mangaId: number;
  sourceId: string;
  found: SManga;
  chapters: SChapter[];
  deleteDownloads: boolean;
}

/** Moves a manga to the one found on another source and returns the id of that one. */
export async function moveToSource({ mangaId, sourceId, found, chapters, deleteDownloads }: Move): Promise<number> {
  // Saving what the other source lists changes nothing in the library yet.
  const id = await saveFromSource(sourceId, found);
  await upsertChaptersFromSource(id, chapters);
  await markMangaChecked(id);
  moveManga(mangaId, id);

  if (deleteDownloads) await deleteMangaDownloads(mangaId);
  else await cancelMangaDownloads(mangaId);
  return id;
}
