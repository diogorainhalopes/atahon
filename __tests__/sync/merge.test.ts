import { computeMerge, type LocalState, type LocalMangaState } from '../../src/sync/merge';
import { historyKeyOf } from '../../src/sync/types';
import type { SyncChapter, SyncManga, SyncSnapshot } from '../../src/sync/types';

function makeSyncChapter(overrides: Partial<SyncChapter> = {}): SyncChapter {
  return {
    sourceUrl: '/chapter/1',
    name: 'Ch. 1',
    chapterNumber: 1,
    volumeNumber: null,
    scanlator: null,
    uploadDate: 500,
    read: false,
    lastPageRead: 0,
    bookmark: false,
    ...overrides,
  };
}

function makeSyncManga(overrides: Partial<SyncManga> = {}): SyncManga {
  return {
    sourceId: '123',
    sourceUrl: '/manga/one',
    title: 'One',
    author: null,
    artist: null,
    description: null,
    status: 1,
    thumbnailUrl: null,
    genre: null,
    smartDownloads: false,
    libraryAddedAt: 1000,
    updatedAt: 1000,
    categories: [],
    chapters: [],
    ...overrides,
  };
}

function makeLocalManga(overrides: Partial<LocalMangaState> = {}): LocalMangaState {
  return { ...makeSyncManga(), id: 1, inLibrary: true, ...overrides };
}

function makeSnapshot(overrides: Partial<SyncSnapshot> = {}): SyncSnapshot {
  return {
    schemaVersion: 1,
    deviceId: 'remote-device',
    deviceName: 'Tablet',
    exportedAt: 2000,
    library: [],
    history: [],
    tombstones: [],
    categories: [],
    extensionRepos: [],
    installedExtensions: [],
    ...overrides,
  };
}

function emptyLocal(): LocalState {
  return {
    manga: [],
    categories: [],
    historyKeys: new Set(),
    repoUrls: new Set(),
    tombstones: [],
  };
}

describe('computeMerge — manga & chapters', () => {
  it('inserts unknown remote manga with chapters and categories', () => {
    const remoteManga = makeSyncManga({ chapters: [makeSyncChapter({ read: true })], categories: ['Reading'] });
    const plan = computeMerge(emptyLocal(), makeSnapshot({ library: [remoteManga] }));

    expect(plan.insertManga).toEqual([remoteManga]);
    expect(plan.updateMangaMeta).toEqual([]);
    expect(plan.insertChapters).toEqual([]);
    expect(plan.updateChapterState).toEqual([]);
  });

  it('applies remote metadata when remote updatedAt is newer', () => {
    const local = emptyLocal();
    local.manga = [makeLocalManga({ updatedAt: 1000, title: 'Old title' })];
    const remote = makeSnapshot({
      library: [makeSyncManga({ updatedAt: 2000, title: 'New title', author: 'A' })],
    });

    const plan = computeMerge(local, remote);
    expect(plan.updateMangaMeta).toEqual([
      {
        mangaId: 1,
        title: 'New title',
        author: 'A',
        artist: null,
        description: null,
        status: 1,
        thumbnailUrl: null,
        genre: null,
        updatedAt: 2000,
      },
    ]);
    expect(plan.insertManga).toEqual([]);
  });

  it('keeps local metadata when local updatedAt is newer or equal', () => {
    const local = emptyLocal();
    local.manga = [makeLocalManga({ updatedAt: 2000 })];
    const plan = computeMerge(
      local,
      makeSnapshot({ library: [makeSyncManga({ updatedAt: 2000, title: 'Remote title' })] }),
    );
    expect(plan.updateMangaMeta).toEqual([]);
  });

  it('re-adds a known non-library manga to the library (browse-cache case)', () => {
    const local = emptyLocal();
    local.manga = [makeLocalManga({ inLibrary: false })];
    const plan = computeMerge(
      local,
      makeSnapshot({ library: [makeSyncManga({ libraryAddedAt: 1500 })] }),
    );
    expect(plan.setInLibrary).toEqual([{ mangaId: 1, libraryAddedAt: 1500 }]);
  });

  it('merges chapter read state monotonically (most progress wins)', () => {
    const local = emptyLocal();
    local.manga = [
      makeLocalManga({
        chapters: [makeSyncChapter({ read: false, lastPageRead: 3, bookmark: true })],
      }),
    ];
    const remote = makeSnapshot({
      library: [
        makeSyncManga({
          chapters: [makeSyncChapter({ read: true, lastPageRead: 1, bookmark: false })],
        }),
      ],
    });

    const plan = computeMerge(local, remote);
    expect(plan.updateChapterState).toEqual([
      { mangaId: 1, sourceUrl: '/chapter/1', read: true, lastPageRead: 3, bookmark: true },
    ]);
  });

  it('emits no chapter update when local state already dominates', () => {
    const local = emptyLocal();
    local.manga = [
      makeLocalManga({
        chapters: [makeSyncChapter({ read: true, lastPageRead: 9, bookmark: true })],
      }),
    ];
    const remote = makeSnapshot({
      library: [
        makeSyncManga({ chapters: [makeSyncChapter({ read: true, lastPageRead: 4 })] }),
      ],
    });
    expect(computeMerge(local, remote).updateChapterState).toEqual([]);
  });

  it('inserts chapters unknown locally, keeping their remote read state', () => {
    const local = emptyLocal();
    local.manga = [makeLocalManga({ chapters: [makeSyncChapter()] })];
    const newChapter = makeSyncChapter({ sourceUrl: '/chapter/2', name: 'Ch. 2', read: true });
    const remote = makeSnapshot({
      library: [makeSyncManga({ chapters: [makeSyncChapter(), newChapter] })],
    });

    const plan = computeMerge(local, remote);
    expect(plan.insertChapters).toEqual([{ mangaId: 1, chapters: [newChapter] }]);
  });

  it('treats manga from different sources as distinct', () => {
    const local = emptyLocal();
    local.manga = [makeLocalManga({ sourceId: '999' })];
    const plan = computeMerge(local, makeSnapshot({ library: [makeSyncManga()] }));
    expect(plan.insertManga).toHaveLength(1);
  });
});

describe('computeMerge — tombstones', () => {
  it('removes a local library manga when a remote tombstone is newer than the local add', () => {
    const local = emptyLocal();
    local.manga = [makeLocalManga({ libraryAddedAt: 1000 })];
    const plan = computeMerge(
      local,
      makeSnapshot({ tombstones: [{ sourceId: '123', sourceUrl: '/manga/one', removedAt: 1500 }] }),
    );
    expect(plan.removeFromLibrary).toEqual([1]);
  });

  it('keeps a local manga re-added after the remote removal', () => {
    const local = emptyLocal();
    local.manga = [makeLocalManga({ libraryAddedAt: 2000 })];
    const plan = computeMerge(
      local,
      makeSnapshot({ tombstones: [{ sourceId: '123', sourceUrl: '/manga/one', removedAt: 1500 }] }),
    );
    expect(plan.removeFromLibrary).toEqual([]);
  });

  it('does not resurrect a manga this device removed after the remote add', () => {
    const local = emptyLocal();
    local.tombstones = [{ sourceId: '123', sourceUrl: '/manga/one', removedAt: 5000 }];
    const plan = computeMerge(
      local,
      makeSnapshot({ library: [makeSyncManga({ libraryAddedAt: 1000 })] }),
    );
    expect(plan.insertManga).toEqual([]);
  });

  it('does not re-add a browse-cached manga removed locally after the remote add', () => {
    const local = emptyLocal();
    local.manga = [makeLocalManga({ inLibrary: false })];
    local.tombstones = [{ sourceId: '123', sourceUrl: '/manga/one', removedAt: 5000 }];
    const plan = computeMerge(
      local,
      makeSnapshot({ library: [makeSyncManga({ libraryAddedAt: 1000 })] }),
    );
    expect(plan.setInLibrary).toEqual([]);
  });

  it('re-imports a manga re-added remotely after the local removal', () => {
    const local = emptyLocal();
    local.tombstones = [{ sourceId: '123', sourceUrl: '/manga/one', removedAt: 1000 }];
    const plan = computeMerge(
      local,
      makeSnapshot({ library: [makeSyncManga({ libraryAddedAt: 3000 })] }),
    );
    expect(plan.insertManga).toHaveLength(1);
  });
});

describe('computeMerge — categories, history, repos', () => {
  it('creates missing categories and unions assignments for known manga', () => {
    const local = emptyLocal();
    local.categories = [{ id: 1, name: 'Reading', order: 0, flags: 0 }];
    local.manga = [makeLocalManga({ categories: ['Reading'] })];
    const remote = makeSnapshot({
      categories: [
        { name: 'Reading', order: 0, flags: 0 },
        { name: 'Favorites', order: 1, flags: 0 },
      ],
      library: [makeSyncManga({ categories: ['Reading', 'Favorites'] })],
    });

    const plan = computeMerge(local, remote);
    expect(plan.createCategories).toEqual([{ name: 'Favorites', order: 1, flags: 0 }]);
    expect(plan.assignCategories).toEqual([{ mangaId: 1, categoryNames: ['Favorites'] }]);
  });

  it('unions history, skipping duplicates and entries for unknown manga', () => {
    const local = emptyLocal();
    local.manga = [makeLocalManga()];
    local.historyKeys = new Set([
      historyKeyOf({
        mangaKey: { sourceId: '123', sourceUrl: '/manga/one' },
        chapterUrl: '/chapter/1',
        readAt: 1500,
        readDuration: 60,
      }),
    ]);
    const remote = makeSnapshot({
      history: [
        // duplicate — already local
        { mangaKey: { sourceId: '123', sourceUrl: '/manga/one' }, chapterUrl: '/chapter/1', readAt: 1500, readDuration: 60 },
        // new — same manga, later read
        { mangaKey: { sourceId: '123', sourceUrl: '/manga/one' }, chapterUrl: '/chapter/2', readAt: 1600, readDuration: 30 },
        // unknown manga — skipped
        { mangaKey: { sourceId: '777', sourceUrl: '/manga/ghost' }, chapterUrl: '/x', readAt: 1700, readDuration: 10 },
      ],
    });

    const plan = computeMerge(local, remote);
    expect(plan.insertHistory).toEqual([
      { mangaKey: { sourceId: '123', sourceUrl: '/manga/one' }, chapterUrl: '/chapter/2', readAt: 1600, readDuration: 30 },
    ]);
  });

  it('keeps history for manga being inserted by the same merge', () => {
    const remoteManga = makeSyncManga();
    const remote = makeSnapshot({
      library: [remoteManga],
      history: [
        { mangaKey: { sourceId: '123', sourceUrl: '/manga/one' }, chapterUrl: '/chapter/1', readAt: 1500, readDuration: 60 },
      ],
    });
    const plan = computeMerge(emptyLocal(), remote);
    expect(plan.insertHistory).toHaveLength(1);
  });

  it('unions extension repos by url', () => {
    const local = emptyLocal();
    local.repoUrls = new Set(['https://a/index.min.json']);
    const remote = makeSnapshot({
      extensionRepos: [
        { url: 'https://a/index.min.json', name: 'A', enabled: true },
        { url: 'https://b/index.min.json', name: 'B', enabled: false },
      ],
    });
    expect(computeMerge(local, remote).addRepos).toEqual([
      { url: 'https://b/index.min.json', name: 'B', enabled: false },
    ]);
  });
});

describe('computeMerge — scenarios', () => {
  it('bootstraps an empty device with everything from the snapshot', () => {
    const remote = makeSnapshot({
      library: [makeSyncManga({ chapters: [makeSyncChapter({ read: true })], categories: ['Reading'] })],
      categories: [{ name: 'Reading', order: 0, flags: 0 }],
      history: [
        { mangaKey: { sourceId: '123', sourceUrl: '/manga/one' }, chapterUrl: '/chapter/1', readAt: 1500, readDuration: 60 },
      ],
      extensionRepos: [{ url: 'https://a/index.min.json', name: 'A', enabled: true }],
    });

    const plan = computeMerge(emptyLocal(), remote);
    expect(plan.insertManga).toHaveLength(1);
    expect(plan.createCategories).toHaveLength(1);
    expect(plan.insertHistory).toHaveLength(1);
    expect(plan.addRepos).toHaveLength(1);
    expect(plan.removeFromLibrary).toEqual([]);
    expect(plan.updateChapterState).toEqual([]);
  });

  it('produces an empty plan when both sides are identical', () => {
    const shared = makeSyncManga({ chapters: [makeSyncChapter({ read: true, lastPageRead: 5 })], categories: ['Reading'] });
    const local = emptyLocal();
    local.manga = [{ ...shared, id: 1, inLibrary: true }];
    local.categories = [{ id: 1, name: 'Reading', order: 0, flags: 0 }];
    local.repoUrls = new Set(['https://a/index.min.json']);
    const remote = makeSnapshot({
      library: [shared],
      categories: [{ name: 'Reading', order: 0, flags: 0 }],
      extensionRepos: [{ url: 'https://a/index.min.json', name: 'A', enabled: true }],
    });

    const plan = computeMerge(local, remote);
    expect(plan).toEqual({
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
    });
  });

  it('merges two diverged devices symmetrically on read progress', () => {
    // Device A read ch1, device B read ch2 — after merging B's snapshot into A,
    // A must gain ch2 progress and keep ch1.
    const ch1 = makeSyncChapter({ sourceUrl: '/chapter/1' });
    const ch2 = makeSyncChapter({ sourceUrl: '/chapter/2', name: 'Ch. 2', chapterNumber: 2 });
    const local = emptyLocal();
    local.manga = [
      makeLocalManga({ chapters: [{ ...ch1, read: true, lastPageRead: 20 }, ch2] }),
    ];
    const remote = makeSnapshot({
      library: [
        makeSyncManga({ chapters: [ch1, { ...ch2, read: true, lastPageRead: 15 }] }),
      ],
    });

    const plan = computeMerge(local, remote);
    expect(plan.updateChapterState).toEqual([
      { mangaId: 1, sourceUrl: '/chapter/2', read: true, lastPageRead: 15, bookmark: false },
    ]);
  });
});
