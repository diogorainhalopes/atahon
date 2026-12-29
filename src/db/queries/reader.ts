import { asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '@db/client';
import type { KnownChapter, KnownManga } from '@/types/extensions';
import {
  chapter,
  manga,
  history,
  type Chapter,
  type Manga,
} from '@db/schema';

export async function getChapterById(id: number): Promise<Chapter | undefined> {
  const rows = await db.select().from(chapter).where(eq(chapter.id, id)).limit(1);
  return rows[0];
}

export async function getMangaById(id: number): Promise<Manga | undefined> {
  const rows = await db.select().from(manga).where(eq(manga.id, id)).limit(1);
  return rows[0];
}

export async function getKnownManga(id: number): Promise<KnownManga> {
  const row = await getMangaById(id);
  if (!row) throw new Error('This manga is no longer saved.');
  return { url: row.sourceUrl, title: row.title, memo: row.memo };
}

export async function getKnownChapter(id: number): Promise<KnownChapter> {
  const row = await getChapterById(id);
  if (!row) throw new Error('This chapter is no longer saved.');
  return {
    url: row.sourceUrl,
    name: row.name,
    number: row.chapterNumber,
    scanlator: row.scanlator,
    memo: row.memo,
  };
}

export async function getChaptersForManga(mangaId: number): Promise<Chapter[]> {
  return db
    .select()
    .from(chapter)
    .where(eq(chapter.mangaId, mangaId))
    .orderBy(desc(chapter.sourceOrder), desc(chapter.chapterNumber), asc(chapter.id));
}

export async function getAdjacentChapters(
  mangaId: number,
  currentId: number,
): Promise<{ prev: Chapter | null; next: Chapter | null }> {
  const all = (await getChaptersForManga(mangaId)).reverse();

  const idx = all.findIndex((c) => c.id === currentId);
  if (idx === -1) return { prev: null, next: null };

  return {
    prev: idx > 0 ? all[idx - 1] : null,
    next: idx < all.length - 1 ? all[idx + 1] : null,
  };
}

export async function saveReadingProgress(
  chapterId: number,
  lastPageRead: number,
): Promise<void> {
  await db
    .update(chapter)
    .set({ lastPageRead })
    .where(eq(chapter.id, chapterId));
}

export async function markChapterRead(chapterId: number): Promise<void> {
  await markChaptersRead([chapterId]);
}

export async function markChaptersRead(chapterIds: number[]): Promise<void> {
  if (chapterIds.length === 0) return;
  await db
    .update(chapter)
    .set({ read: true, readAt: Math.floor(Date.now() / 1000) })
    .where(inArray(chapter.id, chapterIds));
}

export async function markChaptersUnread(chapterIds: number[]): Promise<void> {
  if (chapterIds.length === 0) return;
  await db
    .update(chapter)
    .set({ read: false, readAt: null, lastPageRead: 0 })
    .where(inArray(chapter.id, chapterIds));
}

export async function bulkUpsertHistory(chapterIds: number[], mangaId: number): Promise<void> {
  if (chapterIds.length === 0) return;
  const now = Math.floor(Date.now() / 1000);

  const existing = await db
    .select({ id: history.id, chapterId: history.chapterId })
    .from(history)
    .where(inArray(history.chapterId, chapterIds));

  const existingChapterIds = new Set(existing.map((e) => e.chapterId));
  const toInsert = chapterIds.filter((id) => !existingChapterIds.has(id));
  const toUpdateIds = existing.map((e) => e.id);

  if (toUpdateIds.length > 0) {
    await db.update(history).set({ readAt: now }).where(inArray(history.id, toUpdateIds));
  }
  if (toInsert.length > 0) {
    await db
      .insert(history)
      .values(toInsert.map((chapterId) => ({ chapterId, mangaId, readAt: now })));
  }
}

export async function deleteHistoryForChapters(chapterIds: number[]): Promise<void> {
  if (chapterIds.length === 0) return;
  await db.delete(history).where(inArray(history.chapterId, chapterIds));
}

// ─── History queries ─────────────────────────────────────────────────────────

export interface HistoryEntry {
  historyId: number;
  readAt: number;
  mangaId: number;
  mangaTitle: string;
  sourceId: string;
  thumbnailUrl: string | null;
  chapterId: number;
  chapterName: string;
  chapterNumber: number | null;
}

export async function getReadingHistory(limit: number, offset: number): Promise<HistoryEntry[]> {
  const rows = await db
    .select({
      historyId: history.id,
      readAt: history.readAt,
      mangaId: manga.id,
      mangaTitle: manga.title,
      sourceId: manga.sourceId,
      thumbnailUrl: manga.thumbnailUrl,
      chapterId: chapter.id,
      chapterName: chapter.name,
      chapterNumber: chapter.chapterNumber,
    })
    .from(history)
    .innerJoin(chapter, eq(history.chapterId, chapter.id))
    .innerJoin(manga, eq(history.mangaId, manga.id))
    .orderBy(desc(history.readAt), desc(chapter.chapterNumber), desc(chapter.id))
    .limit(limit)
    .offset(offset);

  return rows;
}

export async function deleteHistoryEntry(historyId: number): Promise<void> {
  await db.delete(history).where(eq(history.id, historyId));
}

export async function clearAllHistory(): Promise<void> {
  await db.delete(history);
}

export async function upsertHistory(
  chapterId: number,
  mangaId: number,
): Promise<void> {
  // Check for existing history entry for this chapter
  const existing = await db
    .select({ id: history.id })
    .from(history)
    .where(eq(history.chapterId, chapterId))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(history)
      .set({ readAt: Math.floor(Date.now() / 1000) })
      .where(eq(history.id, existing[0].id));
  } else {
    await db.insert(history).values({ chapterId, mangaId });
  }
}

// ─── Continue reading ────────────────────────────────────────────────────────

export interface ContinueEntry {
  mangaId: number;
  mangaTitle: string;
  sourceId: string;
  thumbnailUrl: string | null;
  chapterId: number;
  chapterName: string;
  chapterNumber: number | null;
  /** Page to open, counted from 0. */
  page: number;
}

/**
 * The chapter to read next: the last one opened, or the one after it when it was finished.
 * Manga with nothing left to read are passed over.
 */
export async function getContinueReading(): Promise<ContinueEntry | null> {
  const recent = await db
    .select({
      mangaId: manga.id,
      mangaTitle: manga.title,
      sourceId: manga.sourceId,
      thumbnailUrl: manga.thumbnailUrl,
      chapterId: chapter.id,
      chapterName: chapter.name,
      chapterNumber: chapter.chapterNumber,
      page: chapter.lastPageRead,
      read: chapter.read,
    })
    .from(history)
    .innerJoin(chapter, eq(history.chapterId, chapter.id))
    .innerJoin(manga, eq(history.mangaId, manga.id))
    .where(eq(manga.inLibrary, true))
    .orderBy(desc(history.readAt), desc(history.id))
    .limit(30);

  const seen = new Set<number>();
  for (const { read, ...entry } of recent) {
    if (seen.has(entry.mangaId)) continue;
    seen.add(entry.mangaId);
    if (!read) return entry;
    const { next } = await getAdjacentChapters(entry.mangaId, entry.chapterId);
    if (next && !next.read) {
      return {
        ...entry,
        chapterId: next.id,
        chapterName: next.name,
        chapterNumber: next.chapterNumber,
        page: next.lastPageRead,
      };
    }
  }
  return null;
}
