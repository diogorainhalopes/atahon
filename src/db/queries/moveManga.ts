import { asc, eq, inArray } from 'drizzle-orm';
import { matchChapters } from '@/library/matchChapters';
import { db } from '@db/client';
import { chapter, history, manga, mangaCategory, type Chapter } from '@db/schema';

const later = (a: number | null, b: number | null) => (a === null || b === null ? (a ?? b) : Math.max(a, b));

/** The version by the same group, or else the first one. */
function closest(from: Chapter, versions: Chapter[]): Chapter {
  return versions.find((to) => to.scanlator === from.scanlator) ?? versions[0];
}

/**
 * Hands the place in the library from one manga to the other: progress, history, buckets and
 * settings. What the other one already had is kept. Read chapters without a match stay with the
 * old manga, which only leaves the library.
 *
 * Everything runs in one transaction, which has to be synchronous with this driver.
 */
export function moveManga(fromId: number, toId: number): void {
  if (fromId === toId) throw new Error('This is already its source.');
  db.transaction((tx) => {
    const from = tx.select().from(manga).where(eq(manga.id, fromId)).get();
    const to = tx.select().from(manga).where(eq(manga.id, toId)).get();
    if (!from || !to) throw new Error('This manga is no longer saved.');
    // In a fixed order, because the first version stands in when none is by the same group.
    const old = tx.select().from(chapter).where(eq(chapter.mangaId, fromId)).orderBy(asc(chapter.id)).all();
    const fresh = tx.select().from(chapter).where(eq(chapter.mangaId, toId)).orderBy(asc(chapter.id)).all();
    const matches = matchChapters(old, fresh);

    const progress = new Map<number, Pick<Chapter, 'read' | 'readAt' | 'lastPageRead' | 'bookmark'>>();
    for (const [chapterThen, versions] of matches) {
      if (!chapterThen.read && !chapterThen.bookmark && chapterThen.lastPageRead === 0) continue;
      const same = closest(chapterThen, versions);
      for (const version of versions) {
        const now = progress.get(version.id) ?? version;
        progress.set(version.id, {
          read: now.read || chapterThen.read,
          readAt: chapterThen.read ? later(now.readAt, chapterThen.readAt) : now.readAt,
          bookmark: now.bookmark || (version === same && chapterThen.bookmark),
          lastPageRead: version === same ? Math.max(now.lastPageRead, chapterThen.lastPageRead) : now.lastPageRead,
        });
      }
    }
    for (const [id, values] of progress) tx.update(chapter).set(values).where(eq(chapter.id, id)).run();

    // A chapter has one history entry, so one that was read on both sides keeps the later time.
    const entries = tx.select().from(history).where(inArray(history.mangaId, [fromId, toId])).all();
    const entryOf = new Map(entries.filter((e) => e.mangaId === toId).map((e) => [e.chapterId, e]));
    const targetOf = new Map([...matches].map(([a, versions]) => [a.id, closest(a, versions).id]));
    for (const entry of entries) {
      const chapterId = targetOf.get(entry.chapterId);
      if (entry.mangaId !== fromId || chapterId === undefined) continue;
      const there = entryOf.get(chapterId);
      if (there) {
        const readAt = Math.max(there.readAt, entry.readAt);
        tx.update(history).set({ readAt }).where(eq(history.id, there.id)).run();
        tx.delete(history).where(eq(history.id, entry.id)).run();
        entryOf.set(chapterId, { ...there, readAt });
      } else {
        tx.update(history).set({ chapterId, mangaId: toId }).where(eq(history.id, entry.id)).run();
        entryOf.set(chapterId, { ...entry, chapterId, mangaId: toId });
      }
    }

    const buckets = tx.select().from(mangaCategory).where(eq(mangaCategory.mangaId, fromId)).all();
    for (const { categoryId } of buckets) {
      tx.insert(mangaCategory).values({ mangaId: toId, categoryId }).onConflictDoNothing().run();
    }
    tx.delete(mangaCategory).where(eq(mangaCategory.mangaId, fromId)).run();

    const place = placeAfterMove(from, old, fresh, targetOf);
    tx.update(manga)
      .set({
        inLibrary: true,
        libraryAddedAt: from.libraryAddedAt ?? Math.floor(Date.now() / 1000),
        smartDownloads: from.smartDownloads || to.smartDownloads,
        ...place,
      })
      .where(eq(manga.id, toId))
      .run();
    tx.update(manga)
      .set({ inLibrary: false, libraryAddedAt: null, smartDownloads: false, failingSince: null, failedAt: null })
      .where(eq(manga.id, fromId))
      .run();
  });
}

/** Where Continue goes. When the last chapter is not there, the one before it stands in. */
function placeAfterMove(
  from: { lastReadChapterId: number | null; lastReadPage: number },
  old: Chapter[],
  fresh: Chapter[],
  targetOf: Map<number, number>,
): { lastReadChapterId: number; lastReadPage: number } | undefined {
  const last = old.find((c) => c.id === from.lastReadChapterId);
  if (!last) return undefined;
  const same = targetOf.get(last.id);
  if (same !== undefined) return { lastReadChapterId: same, lastReadPage: from.lastReadPage };
  const number = last.chapterNumber;
  if (number === null) return undefined;
  const before = fresh
    .filter((c) => c.chapterNumber !== null && c.chapterNumber < number)
    .sort((a, b) => b.chapterNumber! - a.chapterNumber!)[0];
  return before && { lastReadChapterId: before.id, lastReadPage: 0 };
}
