// Cross-device sync data contracts.
// Local autoincrement DB ids never appear in a snapshot — cross-device
// identity is (sourceId, sourceUrl) for manga, chapter sourceUrl within a
// manga, category name, and extension pkgName.

export const SYNC_SCHEMA_VERSION = 1;

export interface MangaKey {
  sourceId: string;
  sourceUrl: string;
}

export interface SyncChapter {
  sourceUrl: string;
  name: string;
  chapterNumber: number | null;
  volumeNumber: number | null;
  scanlator: string | null;
  uploadDate: number | null;
  read: boolean;
  lastPageRead: number;
  bookmark: boolean;
}

export interface SyncManga {
  sourceId: string;
  sourceUrl: string;
  title: string;
  author: string | null;
  artist: string | null;
  description: string | null;
  status: number;
  thumbnailUrl: string | null;
  genre: string | null;
  smartDownloads: boolean;
  libraryAddedAt: number;
  updatedAt: number;
  categories: string[];
  chapters: SyncChapter[];
}

export interface SyncHistoryEntry {
  mangaKey: MangaKey;
  chapterUrl: string;
  readAt: number;
  readDuration: number;
}

export interface SyncTombstone {
  sourceId: string;
  sourceUrl: string;
  removedAt: number;
}

export interface SyncCategory {
  name: string;
  order: number;
  flags: number;
}

export interface SyncRepo {
  url: string;
  name: string;
  enabled: boolean;
}

export interface SyncExtension {
  pkgName: string;
  versionName: string;
}

export interface SyncSnapshot {
  schemaVersion: number;
  deviceId: string;
  deviceName: string;
  exportedAt: number; // unix seconds
  library: SyncManga[];
  history: SyncHistoryEntry[];
  tombstones: SyncTombstone[];
  categories: SyncCategory[];
  extensionRepos: SyncRepo[];
  installedExtensions: SyncExtension[];
}

export function mangaKeyOf(key: MangaKey): string {
  return `${key.sourceId}\u0000${key.sourceUrl}`;
}

export function historyKeyOf(entry: SyncHistoryEntry): string {
  return `${mangaKeyOf(entry.mangaKey)}\u0000${entry.chapterUrl}\u0000${entry.readAt}`;
}
