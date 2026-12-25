import type { Manga, Chapter, Category, ExtensionRepo, SyncTombstoneRow } from '@db/schema';
import {
  SYNC_SCHEMA_VERSION,
  type SyncChapter,
  type SyncExtension,
  type SyncManga,
  type SyncSnapshot,
} from './types';

export interface SnapshotHistoryRow {
  sourceId: string;
  sourceUrl: string; // manga source url
  chapterUrl: string;
  readAt: number;
  readDuration: number;
}

export interface SnapshotInput {
  deviceId: string;
  deviceName: string;
  exportedAt: number;
  libraryManga: Manga[];
  chaptersByMangaId: Map<number, Chapter[]>;
  categoryNamesByMangaId: Map<number, string[]>;
  categories: Category[];
  history: SnapshotHistoryRow[];
  tombstones: SyncTombstoneRow[];
  repos: ExtensionRepo[];
  installedExtensions: SyncExtension[];
}

export function toSyncChapter(row: Chapter): SyncChapter {
  return {
    sourceUrl: row.sourceUrl,
    name: row.name,
    chapterNumber: row.chapterNumber,
    volumeNumber: row.volumeNumber,
    scanlator: row.scanlator,
    uploadDate: row.uploadDate,
    read: row.read,
    lastPageRead: row.lastPageRead,
    bookmark: row.bookmark,
  };
}

export function toSyncManga(
  row: Manga,
  chapters: Chapter[],
  categories: string[],
): SyncManga {
  return {
    sourceId: row.sourceId,
    sourceUrl: row.sourceUrl,
    title: row.title,
    author: row.author,
    artist: row.artist,
    description: row.description,
    status: row.status,
    thumbnailUrl: row.thumbnailUrl,
    genre: row.genre,
    smartDownloads: row.smartDownloads,
    libraryAddedAt: row.libraryAddedAt ?? row.createdAt,
    updatedAt: row.updatedAt,
    categories,
    chapters: chapters.map(toSyncChapter),
  };
}

/** Reads the local DB + native bridge and produces a snapshot ready to export. */
export async function buildSnapshot(deviceId: string, deviceName: string): Promise<SyncSnapshot> {
  // Deferred requires keep assembleSnapshot pure/importable in tests without DB or native deps
  const { loadSnapshotData } = require('@db/queries/sync') as typeof import('@db/queries/sync');
  const { default: ExtensionBridge } = require('extension-bridge') as typeof import('extension-bridge');

  const data = await loadSnapshotData();
  let installedExtensions: SyncExtension[] = [];
  try {
    const installed = await ExtensionBridge.getInstalledExtensions();
    installedExtensions = installed.map((e) => ({
      pkgName: e.pkgName,
      versionName: e.versionName,
    }));
  } catch {
    // Extension bridge unavailable (e.g. first boot) — export without extension list
  }

  return assembleSnapshot({
    ...data,
    deviceId,
    deviceName,
    exportedAt: Math.floor(Date.now() / 1000),
    installedExtensions,
  });
}

export function assembleSnapshot(input: SnapshotInput): SyncSnapshot {
  return {
    schemaVersion: SYNC_SCHEMA_VERSION,
    deviceId: input.deviceId,
    deviceName: input.deviceName,
    exportedAt: input.exportedAt,
    library: input.libraryManga.map((m) =>
      toSyncManga(
        m,
        input.chaptersByMangaId.get(m.id) ?? [],
        input.categoryNamesByMangaId.get(m.id) ?? [],
      ),
    ),
    history: input.history.map((h) => ({
      mangaKey: { sourceId: h.sourceId, sourceUrl: h.sourceUrl },
      chapterUrl: h.chapterUrl,
      readAt: h.readAt,
      readDuration: h.readDuration,
    })),
    tombstones: input.tombstones.map((t) => ({
      sourceId: t.sourceId,
      sourceUrl: t.sourceUrl,
      removedAt: t.removedAt,
    })),
    categories: input.categories.map((c) => ({
      name: c.name,
      order: c.order,
      flags: c.flags,
    })),
    extensionRepos: input.repos.map((r) => ({
      url: r.url,
      name: r.name,
      enabled: r.enabled,
    })),
    installedExtensions: input.installedExtensions,
  };
}
