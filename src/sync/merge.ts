// Pure, transport-agnostic merge engine. Takes the local sync-relevant state
// and one remote snapshot, and produces a MergePlan of DB operations.
// Never touches the DB, files, or native modules — see db/queries/sync.ts
// for the apply side.

import {
  historyKeyOf,
  mangaKeyOf,
  type SyncCategory,
  type SyncChapter,
  type SyncHistoryEntry,
  type SyncManga,
  type SyncRepo,
  type SyncSnapshot,
  type SyncTombstone,
} from './types';

export interface LocalMangaState extends SyncManga {
  id: number;
  inLibrary: boolean;
}

export interface LocalState {
  manga: LocalMangaState[]; // all locally known manga (library and browse-cached)
  categories: (SyncCategory & { id: number })[];
  historyKeys: Set<string>; // historyKeyOf() of every local history row
  repoUrls: Set<string>;
  tombstones: SyncTombstone[];
}

export interface MangaMetaUpdate {
  mangaId: number;
  title: string;
  author: string | null;
  artist: string | null;
  description: string | null;
  status: number;
  thumbnailUrl: string | null;
  genre: string | null;
  updatedAt: number;
}

export interface ChapterStateUpdate {
  mangaId: number;
  sourceUrl: string;
  read: boolean;
  lastPageRead: number;
  bookmark: boolean;
}

export interface MergePlan {
  insertManga: SyncManga[]; // unknown manga, inserted into the library with chapters + categories
  updateMangaMeta: MangaMetaUpdate[]; // last-write-wins on updatedAt
  setInLibrary: { mangaId: number; libraryAddedAt: number }[];
  removeFromLibrary: number[]; // local manga ids, from remote tombstones
  insertChapters: { mangaId: number; chapters: SyncChapter[] }[];
  updateChapterState: ChapterStateUpdate[]; // monotonic: read/bookmark OR, lastPageRead max
  createCategories: SyncCategory[];
  assignCategories: { mangaId: number; categoryNames: string[] }[];
  insertHistory: SyncHistoryEntry[];
  addRepos: SyncRepo[];
}

export function computeMerge(local: LocalState, remote: SyncSnapshot): MergePlan {
  const plan: MergePlan = {
    insertManga: [],
    updateMangaMeta: [],
    setInLibrary: [],
    removeFromLibrary: [],
    insertChapters: [],
    updateChapterState: [],
    createCategories: [],
    assignCategories: [],
    insertHistory: [],
    addRepos: [],
  };

  const localByKey = new Map<string, LocalMangaState>();
  for (const m of local.manga) localByKey.set(mangaKeyOf(m), m);

  const localTombstoneByKey = new Map<string, number>();
  for (const t of local.tombstones) localTombstoneByKey.set(mangaKeyOf(t), t.removedAt);

  const insertedKeys = new Set<string>();

  // ── Library manga ──
  for (const remoteManga of remote.library) {
    const key = mangaKeyOf(remoteManga);
    const localManga = localByKey.get(key);
    // A local removal newer than (or simultaneous with) the remote add wins:
    // don't resurrect what this device deliberately removed.
    const removedLocallyAfterRemoteAdd =
      (localTombstoneByKey.get(key) ?? -1) >= remoteManga.libraryAddedAt;

    if (!localManga) {
      if (!removedLocallyAfterRemoteAdd) {
        plan.insertManga.push(remoteManga);
        insertedKeys.add(key);
      }
      continue;
    }

    if (remoteManga.updatedAt > localManga.updatedAt) {
      plan.updateMangaMeta.push({
        mangaId: localManga.id,
        title: remoteManga.title,
        author: remoteManga.author,
        artist: remoteManga.artist,
        description: remoteManga.description,
        status: remoteManga.status,
        thumbnailUrl: remoteManga.thumbnailUrl,
        genre: remoteManga.genre,
        updatedAt: remoteManga.updatedAt,
      });
    }

    if (!localManga.inLibrary && !removedLocallyAfterRemoteAdd) {
      plan.setInLibrary.push({
        mangaId: localManga.id,
        libraryAddedAt: remoteManga.libraryAddedAt,
      });
    }

    // Chapters: state merges monotonically; unknown chapters are inserted as-is.
    const localChapterByUrl = new Map<string, SyncChapter>();
    for (const c of localManga.chapters) localChapterByUrl.set(c.sourceUrl, c);

    const newChapters: SyncChapter[] = [];
    for (const remoteChapter of remoteManga.chapters) {
      const localChapter = localChapterByUrl.get(remoteChapter.sourceUrl);
      if (!localChapter) {
        newChapters.push(remoteChapter);
        continue;
      }
      const merged = {
        read: localChapter.read || remoteChapter.read,
        lastPageRead: Math.max(localChapter.lastPageRead, remoteChapter.lastPageRead),
        bookmark: localChapter.bookmark || remoteChapter.bookmark,
      };
      if (
        merged.read !== localChapter.read ||
        merged.lastPageRead !== localChapter.lastPageRead ||
        merged.bookmark !== localChapter.bookmark
      ) {
        plan.updateChapterState.push({
          mangaId: localManga.id,
          sourceUrl: remoteChapter.sourceUrl,
          ...merged,
        });
      }
    }
    if (newChapters.length > 0) {
      plan.insertChapters.push({ mangaId: localManga.id, chapters: newChapters });
    }

    // Category assignments union (for known manga; inserted manga carry their own)
    const missingCategories = remoteManga.categories.filter(
      (name) => !localManga.categories.includes(name),
    );
    if (missingCategories.length > 0) {
      plan.assignCategories.push({ mangaId: localManga.id, categoryNames: missingCategories });
    }
  }

  // ── Tombstones: a remote removal newer than our add removes locally ──
  for (const tombstone of remote.tombstones) {
    const localManga = localByKey.get(mangaKeyOf(tombstone));
    if (localManga && localManga.inLibrary && tombstone.removedAt > localManga.libraryAddedAt) {
      plan.removeFromLibrary.push(localManga.id);
    }
  }

  // ── Categories: create missing ones by name ──
  const localCategoryNames = new Set(local.categories.map((c) => c.name));
  for (const remoteCategory of remote.categories) {
    if (!localCategoryNames.has(remoteCategory.name)) {
      plan.createCategories.push(remoteCategory);
    }
  }

  // ── History: union, entries for locally unknown manga are skipped ──
  for (const entry of remote.history) {
    if (local.historyKeys.has(historyKeyOf(entry))) continue;
    const key = mangaKeyOf(entry.mangaKey);
    if (localByKey.has(key) || insertedKeys.has(key)) {
      plan.insertHistory.push(entry);
    }
  }

  // ── Extension repos: union by URL ──
  for (const repo of remote.extensionRepos) {
    if (!local.repoUrls.has(repo.url)) {
      plan.addRepos.push(repo);
    }
  }

  return plan;
}
