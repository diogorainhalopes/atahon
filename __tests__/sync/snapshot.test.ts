import { assembleSnapshot, type SnapshotInput } from '../../src/sync/snapshot';
import { SYNC_SCHEMA_VERSION } from '../../src/sync/types';
import type { Manga, Chapter } from '../../src/db/schema';

function makeMangaRow(overrides: Partial<Manga> = {}): Manga {
  return {
    id: 1,
    sourceId: '123',
    sourceUrl: '/manga/one',
    title: 'One',
    author: 'Author',
    artist: null,
    description: null,
    status: 1,
    thumbnailUrl: 'https://x/thumb.jpg',
    genre: '["Action"]',
    inLibrary: true,
    libraryAddedAt: 1000,
    lastUpdatedAt: null,
    initialized: true,
    smartDownloads: false,
    lastReadChapterId: null,
    lastReadPage: 0,
    createdAt: 900,
    updatedAt: 1100,
    ...overrides,
  };
}

function makeChapterRow(overrides: Partial<Chapter> = {}): Chapter {
  return {
    id: 10,
    mangaId: 1,
    sourceUrl: '/chapter/1',
    name: 'Ch. 1',
    chapterNumber: 1,
    volumeNumber: null,
    scanlator: null,
    uploadDate: 500,
    read: true,
    lastPageRead: 5,
    bookmark: false,
    downloadStatus: 3,
    downloadedAt: 600,
    createdAt: 400,
    ...overrides,
  };
}

function emptyInput(): SnapshotInput {
  return {
    deviceId: 'device-1',
    deviceName: 'Phone',
    exportedAt: 2000,
    libraryManga: [],
    chaptersByMangaId: new Map(),
    categoryNamesByMangaId: new Map(),
    categories: [],
    history: [],
    tombstones: [],
    repos: [],
    installedExtensions: [],
  };
}

describe('assembleSnapshot', () => {
  it('stamps schema version, device identity and export time', () => {
    const snap = assembleSnapshot(emptyInput());
    expect(snap.schemaVersion).toBe(SYNC_SCHEMA_VERSION);
    expect(snap.deviceId).toBe('device-1');
    expect(snap.deviceName).toBe('Phone');
    expect(snap.exportedAt).toBe(2000);
    expect(snap.library).toEqual([]);
    expect(snap.history).toEqual([]);
  });

  it('maps manga rows with chapters and category names, without local ids', () => {
    const input = emptyInput();
    input.libraryManga = [makeMangaRow()];
    input.chaptersByMangaId = new Map([[1, [makeChapterRow()]]]);
    input.categoryNamesByMangaId = new Map([[1, ['Reading']]]);

    const snap = assembleSnapshot(input);

    expect(snap.library).toHaveLength(1);
    const m = snap.library[0];
    expect(m).not.toHaveProperty('id');
    expect(m.sourceId).toBe('123');
    expect(m.sourceUrl).toBe('/manga/one');
    expect(m.title).toBe('One');
    expect(m.libraryAddedAt).toBe(1000);
    expect(m.updatedAt).toBe(1100);
    expect(m.categories).toEqual(['Reading']);
    expect(m.chapters).toHaveLength(1);
    const c = m.chapters[0];
    expect(c).not.toHaveProperty('id');
    expect(c).not.toHaveProperty('downloadStatus');
    expect(c).toEqual({
      sourceUrl: '/chapter/1',
      name: 'Ch. 1',
      chapterNumber: 1,
      volumeNumber: null,
      scanlator: null,
      uploadDate: 500,
      read: true,
      lastPageRead: 5,
      bookmark: false,
    });
  });

  it('falls back to createdAt when libraryAddedAt is missing', () => {
    const input = emptyInput();
    input.libraryManga = [makeMangaRow({ libraryAddedAt: null })];
    const snap = assembleSnapshot(input);
    expect(snap.library[0].libraryAddedAt).toBe(900);
  });

  it('maps history entries with manga keys', () => {
    const input = emptyInput();
    input.history = [
      { sourceId: '123', sourceUrl: '/manga/one', chapterUrl: '/chapter/1', readAt: 1500, readDuration: 60 },
    ];
    const snap = assembleSnapshot(input);
    expect(snap.history).toEqual([
      {
        mangaKey: { sourceId: '123', sourceUrl: '/manga/one' },
        chapterUrl: '/chapter/1',
        readAt: 1500,
        readDuration: 60,
      },
    ]);
  });

  it('passes through tombstones, categories, repos, extensions', () => {
    const input = emptyInput();
    input.tombstones = [{ id: 1, sourceId: '9', sourceUrl: '/m', removedAt: 42 }];
    input.categories = [{ id: 2, name: 'Reading', order: 0, flags: 0, createdAt: 1 }];
    input.repos = [
      {
        id: 3,
        url: 'https://repo/index.min.json',
        name: 'Keiyoushi',
        enabled: true,
        lastFetchedAt: null,
        createdAt: 1,
      },
    ];
    input.installedExtensions = [{ pkgName: 'eu.kanade.en.source', versionName: '1.4.2' }];

    const snap = assembleSnapshot(input);
    expect(snap.tombstones).toEqual([{ sourceId: '9', sourceUrl: '/m', removedAt: 42 }]);
    expect(snap.categories).toEqual([{ name: 'Reading', order: 0, flags: 0 }]);
    expect(snap.extensionRepos).toEqual([
      { url: 'https://repo/index.min.json', name: 'Keiyoushi', enabled: true },
    ]);
    expect(snap.installedExtensions).toEqual([{ pkgName: 'eu.kanade.en.source', versionName: '1.4.2' }]);
  });
});
