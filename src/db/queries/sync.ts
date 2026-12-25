import { eq, lt, and, inArray } from 'drizzle-orm';
import { db } from '@db/client';
import {
  category,
  chapter,
  extensionRepo,
  history,
  manga,
  mangaCategory,
  syncTombstone,
  type Chapter,
  type SyncTombstoneRow,
} from '@db/schema';
import type { SnapshotHistoryRow, SnapshotInput } from '@/sync/snapshot';
import { toSyncManga } from '@/sync/snapshot';
import type { LocalState, MergePlan } from '@/sync/merge';
import type { SyncSnapshot } from '@/sync/types';
import { historyKeyOf, mangaKeyOf } from '@/sync/types';

const TOMBSTONE_RETENTION_SECONDS = 90 * 24 * 60 * 60; // 90 days

export async function recordTombstoneForManga(mangaId: number): Promise<void> {
  const rows = await db
    .select({ sourceId: manga.sourceId, sourceUrl: manga.sourceUrl })
    .from(manga)
    .where(eq(manga.id, mangaId))
    .limit(1);
  if (!rows[0]) return;

  const removedAt = Math.floor(Date.now() / 1000);
  await db
    .insert(syncTombstone)
    .values({ sourceId: rows[0].sourceId, sourceUrl: rows[0].sourceUrl, removedAt })
    .onConflictDoUpdate({
      target: [syncTombstone.sourceId, syncTombstone.sourceUrl],
      set: { removedAt },
    });
}

export async function clearTombstone(sourceId: string, sourceUrl: string): Promise<void> {
  await db
    .delete(syncTombstone)
    .where(and(eq(syncTombstone.sourceId, sourceId), eq(syncTombstone.sourceUrl, sourceUrl)));
}

export async function getAllTombstones(): Promise<SyncTombstoneRow[]> {
  return db.select().from(syncTombstone);
}

export async function pruneTombstones(): Promise<void> {
  const cutoff = Math.floor(Date.now() / 1000) - TOMBSTONE_RETENTION_SECONDS;
  await db.delete(syncTombstone).where(lt(syncTombstone.removedAt, cutoff));
}

// ─── Snapshot export data ─────────────────────────────────────────────────────

const ID_BATCH = 500; // stay under sqlite's bound-parameter limit

export type SnapshotData = Omit<
  SnapshotInput,
  'deviceId' | 'deviceName' | 'exportedAt' | 'installedExtensions'
>;

export async function loadSnapshotData(): Promise<SnapshotData> {
  const libraryManga = await db.select().from(manga).where(eq(manga.inLibrary, true));
  const mangaIds = libraryManga.map((m) => m.id);

  const chaptersByMangaId = new Map<number, Chapter[]>();
  for (let i = 0; i < mangaIds.length; i += ID_BATCH) {
    const batch = mangaIds.slice(i, i + ID_BATCH);
    const rows = await db.select().from(chapter).where(inArray(chapter.mangaId, batch));
    for (const row of rows) {
      const list = chaptersByMangaId.get(row.mangaId);
      if (list) list.push(row);
      else chaptersByMangaId.set(row.mangaId, [row]);
    }
  }

  const categories = await db.select().from(category).orderBy(category.order);

  const assignments = await db
    .select({ mangaId: mangaCategory.mangaId, name: category.name })
    .from(mangaCategory)
    .innerJoin(category, eq(mangaCategory.categoryId, category.id));
  const categoryNamesByMangaId = new Map<number, string[]>();
  for (const row of assignments) {
    const list = categoryNamesByMangaId.get(row.mangaId);
    if (list) list.push(row.name);
    else categoryNamesByMangaId.set(row.mangaId, [row.name]);
  }

  const historyRows: SnapshotHistoryRow[] = await db
    .select({
      sourceId: manga.sourceId,
      sourceUrl: manga.sourceUrl,
      chapterUrl: chapter.sourceUrl,
      readAt: history.readAt,
      readDuration: history.readDuration,
    })
    .from(history)
    .innerJoin(chapter, eq(history.chapterId, chapter.id))
    .innerJoin(manga, eq(history.mangaId, manga.id));

  const tombstones = await getAllTombstones();
  const repos = await db.select().from(extensionRepo).orderBy(extensionRepo.createdAt);

  return {
    libraryManga,
    chaptersByMangaId,
    categoryNamesByMangaId,
    categories,
    history: historyRows,
    tombstones,
    repos,
  };
}

// ─── Merge input / apply ──────────────────────────────────────────────────────

/**
 * Loads the local state the merge engine needs. Chapters and category names
 * are only loaded for manga that also appear in the remote snapshot — the
 * merge never needs them for anything else.
 */
export async function loadLocalState(remote: SyncSnapshot): Promise<LocalState> {
  const remoteKeys = new Set(remote.library.map((m) => mangaKeyOf(m)));

  const allManga = await db.select().from(manga);
  const relevantIds = allManga.filter((m) => remoteKeys.has(mangaKeyOf(m))).map((m) => m.id);

  const chaptersByMangaId = new Map<number, Chapter[]>();
  const categoryNamesByMangaId = new Map<number, string[]>();
  for (let i = 0; i < relevantIds.length; i += ID_BATCH) {
    const batch = relevantIds.slice(i, i + ID_BATCH);
    const chapterRows = await db.select().from(chapter).where(inArray(chapter.mangaId, batch));
    for (const row of chapterRows) {
      const list = chaptersByMangaId.get(row.mangaId);
      if (list) list.push(row);
      else chaptersByMangaId.set(row.mangaId, [row]);
    }
    const assignmentRows = await db
      .select({ mangaId: mangaCategory.mangaId, name: category.name })
      .from(mangaCategory)
      .innerJoin(category, eq(mangaCategory.categoryId, category.id))
      .where(inArray(mangaCategory.mangaId, batch));
    for (const row of assignmentRows) {
      const list = categoryNamesByMangaId.get(row.mangaId);
      if (list) list.push(row.name);
      else categoryNamesByMangaId.set(row.mangaId, [row.name]);
    }
  }

  const categories = await db.select().from(category);

  const historyRows = await db
    .select({
      sourceId: manga.sourceId,
      sourceUrl: manga.sourceUrl,
      chapterUrl: chapter.sourceUrl,
      readAt: history.readAt,
    })
    .from(history)
    .innerJoin(chapter, eq(history.chapterId, chapter.id))
    .innerJoin(manga, eq(history.mangaId, manga.id));
  const historyKeys = new Set(
    historyRows.map((h) =>
      historyKeyOf({
        mangaKey: { sourceId: h.sourceId, sourceUrl: h.sourceUrl },
        chapterUrl: h.chapterUrl,
        readAt: h.readAt,
        readDuration: 0,
      }),
    ),
  );

  const repoRows = await db.select({ url: extensionRepo.url }).from(extensionRepo);
  const tombstones = await getAllTombstones();

  return {
    manga: allManga.map((m) => ({
      ...toSyncManga(m, chaptersByMangaId.get(m.id) ?? [], categoryNamesByMangaId.get(m.id) ?? []),
      id: m.id,
      inLibrary: m.inLibrary,
    })),
    categories: categories.map((c) => ({ id: c.id, name: c.name, order: c.order, flags: c.flags })),
    historyKeys,
    repoUrls: new Set(repoRows.map((r) => r.url)),
    tombstones: tombstones.map((t) => ({
      sourceId: t.sourceId,
      sourceUrl: t.sourceUrl,
      removedAt: t.removedAt,
    })),
  };
}

/** Applies a MergePlan atomically. Either everything lands or nothing does. */
export async function applyMergePlan(plan: MergePlan): Promise<void> {
  await db.transaction(async (tx) => {
    // Categories first — manga inserts and assignments resolve names to ids.
    for (const c of plan.createCategories) {
      await tx
        .insert(category)
        .values({ name: c.name, order: c.order, flags: c.flags })
        .onConflictDoNothing();
    }
    const categoryRows = await tx.select().from(category);
    const categoryIdByName = new Map(categoryRows.map((c) => [c.name, c.id]));

    // Track ids of manga inserted in this merge, for history resolution.
    const mangaIdByKey = new Map<string, number>();

    for (const m of plan.insertManga) {
      const inserted = await tx
        .insert(manga)
        .values({
          sourceId: m.sourceId,
          sourceUrl: m.sourceUrl,
          title: m.title,
          author: m.author,
          artist: m.artist,
          description: m.description,
          status: m.status,
          thumbnailUrl: m.thumbnailUrl,
          genre: m.genre,
          smartDownloads: m.smartDownloads,
          inLibrary: true,
          libraryAddedAt: m.libraryAddedAt,
          initialized: false,
          updatedAt: m.updatedAt,
        })
        .returning({ id: manga.id });
      const mangaId = inserted[0].id;
      mangaIdByKey.set(mangaKeyOf(m), mangaId);

      for (let i = 0; i < m.chapters.length; i += ID_BATCH) {
        const batch = m.chapters.slice(i, i + ID_BATCH);
        await tx
          .insert(chapter)
          .values(batch.map((c) => ({ ...c, mangaId })))
          .onConflictDoNothing();
      }
      for (const name of m.categories) {
        const categoryId = categoryIdByName.get(name);
        if (categoryId !== undefined) {
          await tx.insert(mangaCategory).values({ mangaId, categoryId }).onConflictDoNothing();
        }
      }
    }

    for (const u of plan.updateMangaMeta) {
      const { mangaId, ...meta } = u;
      await tx.update(manga).set(meta).where(eq(manga.id, mangaId));
    }

    for (const s of plan.setInLibrary) {
      await tx
        .update(manga)
        .set({ inLibrary: true, libraryAddedAt: s.libraryAddedAt })
        .where(eq(manga.id, s.mangaId));
    }

    for (const mangaId of plan.removeFromLibrary) {
      await tx
        .update(manga)
        .set({ inLibrary: false, libraryAddedAt: null })
        .where(eq(manga.id, mangaId));
    }

    for (const ins of plan.insertChapters) {
      for (let i = 0; i < ins.chapters.length; i += ID_BATCH) {
        const batch = ins.chapters.slice(i, i + ID_BATCH);
        await tx
          .insert(chapter)
          .values(batch.map((c) => ({ ...c, mangaId: ins.mangaId })))
          .onConflictDoNothing();
      }
    }

    for (const u of plan.updateChapterState) {
      await tx
        .update(chapter)
        .set({ read: u.read, lastPageRead: u.lastPageRead, bookmark: u.bookmark })
        .where(and(eq(chapter.mangaId, u.mangaId), eq(chapter.sourceUrl, u.sourceUrl)));
    }

    for (const a of plan.assignCategories) {
      for (const name of a.categoryNames) {
        const categoryId = categoryIdByName.get(name);
        if (categoryId !== undefined) {
          await tx
            .insert(mangaCategory)
            .values({ mangaId: a.mangaId, categoryId })
            .onConflictDoNothing();
        }
      }
    }

    for (const h of plan.insertHistory) {
      let mangaId = mangaIdByKey.get(mangaKeyOf(h.mangaKey));
      if (mangaId === undefined) {
        const rows = await tx
          .select({ id: manga.id })
          .from(manga)
          .where(
            and(
              eq(manga.sourceId, h.mangaKey.sourceId),
              eq(manga.sourceUrl, h.mangaKey.sourceUrl),
            ),
          )
          .limit(1);
        mangaId = rows[0]?.id;
      }
      if (mangaId === undefined) continue;

      const chapterRows = await tx
        .select({ id: chapter.id })
        .from(chapter)
        .where(and(eq(chapter.mangaId, mangaId), eq(chapter.sourceUrl, h.chapterUrl)))
        .limit(1);
      if (!chapterRows[0]) continue;

      await tx.insert(history).values({
        chapterId: chapterRows[0].id,
        mangaId,
        readAt: h.readAt,
        readDuration: h.readDuration,
      });
    }

    for (const r of plan.addRepos) {
      await tx
        .insert(extensionRepo)
        .values({ url: r.url, name: r.name, enabled: r.enabled })
        .onConflictDoNothing();
    }
  });
}
