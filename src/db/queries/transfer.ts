import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '@db/client';
import { category, chapter, extensionRepo, history, manga, mangaCategory } from '@db/schema';
import type { FileChapter, FileManga, FileRepo, LibraryFile } from '@/transfer/format';
import { planImport, type ImportMode, type ImportPlan, type LocalChapter, type LocalLibrary, type LocalManga } from '@/transfer/plan';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** SQLite allows a limited number of values in one statement. */
const BATCH = 50;

function inBatches<T>(items: T[], run: (batch: T[]) => void): void {
  for (let i = 0; i < items.length; i += BATCH) run(items.slice(i, i + BATCH));
}

/** Everything about the library that a file can hold. Synchronous, so it can be part of a transaction. */
export function readLibrary(from: Pick<Tx, 'select'> = db): LocalLibrary {
  const openedAt = new Map<number, number>();
  for (const entry of from.select({ chapterId: history.chapterId, readAt: history.readAt }).from(history).all()) {
    openedAt.set(entry.chapterId, Math.max(entry.readAt, openedAt.get(entry.chapterId) ?? 0));
  }

  const chapters = new Map<number, LocalChapter[]>();
  const urlOf = new Map<number, string>();
  for (const row of from.select().from(chapter).orderBy(asc(chapter.id)).all()) {
    urlOf.set(row.id, row.sourceUrl);
    const siblings = chapters.get(row.mangaId) ?? [];
    if (siblings.length === 0) chapters.set(row.mangaId, siblings);
    siblings.push({
      id: row.id,
      downloaded: row.downloadStatus !== 0,
      url: row.sourceUrl,
      name: row.name,
      number: row.chapterNumber,
      volume: row.volumeNumber,
      order: row.sourceOrder,
      scanlator: row.scanlator,
      uploadDate: row.uploadDate,
      memo: row.memo,
      read: row.read,
      readAt: row.readAt,
      page: row.lastPageRead,
      bookmark: row.bookmark,
      openedAt: openedAt.get(row.id) ?? null,
    });
  }

  const buckets = from.select().from(category).orderBy(asc(category.order), asc(category.createdAt), asc(category.id)).all();
  const nameOf = new Map(buckets.map((b) => [b.id, b.name]));
  const bucketsOf = new Map<number, string[]>();
  for (const { mangaId, categoryId } of from.select().from(mangaCategory).all()) {
    const name = nameOf.get(categoryId);
    if (name !== undefined) bucketsOf.set(mangaId, [...(bucketsOf.get(mangaId) ?? []), name]);
  }

  return {
    buckets: buckets.map(({ name, order, createdAt }) => ({ name, order, createdAt })),
    manga: from
      .select()
      .from(manga)
      .orderBy(asc(manga.id))
      .all()
      .map(
        (row): LocalManga => ({
          id: row.id,
          sourceId: row.sourceId,
          url: row.sourceUrl,
          title: row.title,
          author: row.author,
          artist: row.artist,
          description: row.description,
          status: row.status,
          thumbnailUrl: row.thumbnailUrl,
          genre: row.genre,
          memo: row.memo,
          initialized: row.initialized,
          inLibrary: row.inLibrary,
          addedAt: row.libraryAddedAt,
          smartDownloads: row.smartDownloads,
          lastChapter: urlOf.get(row.lastReadChapterId ?? -1) ?? null,
          lastPage: row.lastReadPage,
          buckets: bucketsOf.get(row.id) ?? [],
          chapters: chapters.get(row.id) ?? [],
        }),
      ),
  };
}

export function readRepos(): FileRepo[] {
  return db
    .select({ url: extensionRepo.url, name: extensionRepo.name, enabled: extensionRepo.enabled })
    .from(extensionRepo)
    .orderBy(asc(extensionRepo.id))
    .all();
}

const chapterRow = (mangaId: number, c: FileChapter) => ({
  mangaId,
  sourceUrl: c.url,
  name: c.name,
  chapterNumber: c.number,
  volumeNumber: c.volume,
  sourceOrder: c.order,
  scanlator: c.scanlator,
  uploadDate: c.uploadDate,
  memo: c.memo,
  read: c.read,
  readAt: c.readAt,
  lastPageRead: c.page,
  bookmark: c.bookmark,
});

const mangaRow = (m: FileManga) => ({
  sourceId: m.sourceId,
  sourceUrl: m.url,
  title: m.title,
  author: m.author,
  artist: m.artist,
  description: m.description,
  status: m.status,
  thumbnailUrl: m.thumbnailUrl,
  genre: m.genre,
  memo: m.memo,
  initialized: m.initialized,
});

/**
 * Puts a library file into the database and returns what was done. All of it runs in one
 * transaction, which has to be synchronous with this driver, so a failure changes nothing.
 * Downloaded files of removed manga are left for the caller.
 */
export function importLibrary(file: LibraryFile, mode: ImportMode): ImportPlan {
  return db.transaction((tx) => {
    // Planned here, and not when the summary was shown, because the library may have changed since.
    const plan = planImport(readLibrary(tx), file, mode);

    inBatches(plan.removeManga, (ids) => tx.delete(manga).where(inArray(manga.id, ids)).run());
    inBatches(plan.removeBuckets, (names) => tx.delete(category).where(inArray(category.name, names)).run());
    if (mode === 'add') {
      const last = Math.max(0, ...tx.select({ order: category.order }).from(category).all().map((b) => b.order));
      inBatches(plan.addBuckets, (batch) => tx.insert(category).values(batch.map(({ name }) => ({ name, order: last }))).run());
    } else {
      for (const { name, order, createdAt } of file.buckets) {
        tx.insert(category)
          .values({ name, order, createdAt })
          .onConflictDoUpdate({ target: category.name, set: { order, createdAt } })
          .run();
      }
    }
    const bucketId = new Map(tx.select().from(category).all().map((b) => [b.name, b.id]));

    const addChapters = (mangaId: number, added: FileChapter[]) => {
      inBatches(added, (batch) => tx.insert(chapter).values(batch.map((c) => chapterRow(mangaId, c))).run());
      const opened = added.filter((c) => c.openedAt !== null);
      if (opened.length === 0) return;
      const ids = idsByUrl(mangaId);
      inBatches(opened, (batch) =>
        tx.insert(history).values(batch.map((c) => ({ mangaId, chapterId: ids.get(c.url)!, readAt: c.openedAt! }))).run(),
      );
    };
    const idsByUrl = (mangaId: number) =>
      new Map(
        tx.select({ id: chapter.id, url: chapter.sourceUrl }).from(chapter).where(eq(chapter.mangaId, mangaId)).all().map((c) => [c.url, c.id]),
      );
    /** After the chapters, because one of them can be the last one read. */
    const setPlace = (mangaId: number, place: NonNullable<ImportPlan['changeManga'][number]['place']>) => {
      const last = place.lastChapter === null ? undefined : idsByUrl(mangaId).get(place.lastChapter);
      tx.update(manga)
        .set({
          inLibrary: place.inLibrary,
          libraryAddedAt: place.addedAt,
          smartDownloads: place.smartDownloads,
          lastReadChapterId: last ?? null,
          lastReadPage: last === undefined ? 0 : place.lastPage,
        })
        .where(eq(manga.id, mangaId))
        .run();
      tx.delete(mangaCategory).where(eq(mangaCategory.mangaId, mangaId)).run();
      for (const name of place.buckets) {
        const categoryId = bucketId.get(name);
        if (categoryId !== undefined) tx.insert(mangaCategory).values({ mangaId, categoryId }).run();
      }
    };

    for (const added of plan.addManga) {
      const { id } = tx.insert(manga).values(mangaRow(added)).returning({ id: manga.id }).get();
      addChapters(id, added.chapters);
      setPlace(id, added);
    }
    for (const change of plan.changeManga) {
      for (const { id, read, readAt, page, bookmark, openedAt } of change.progress) {
        tx.update(chapter).set({ read, readAt, lastPageRead: page, bookmark }).where(eq(chapter.id, id)).run();
        tx.delete(history).where(eq(history.chapterId, id)).run();
        if (openedAt !== null) tx.insert(history).values({ mangaId: change.id, chapterId: id, readAt: openedAt }).run();
      }
      addChapters(change.id, change.addChapters);
      if (change.place) setPlace(change.id, change.place);
    }
    return plan;
  });
}
