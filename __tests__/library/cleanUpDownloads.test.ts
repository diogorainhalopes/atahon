import { DatabaseSync } from 'node:sqlite';
import { migrationStatements } from '../../src/db/migrations/migrations';

const mockSqlite = new DatabaseSync(':memory:');
const mockSizes = new Map<string, number>();
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@db/client', () => ({
  db: jest.requireActual<typeof import('drizzle-orm/sqlite-proxy')>('drizzle-orm/sqlite-proxy').drizzle(async (query, params, method) => {
    const statement = mockSqlite.prepare(query);
    if (method === 'run') return { rows: [statement.run(...params)] };
    return { rows: statement.all(...params).map((row) => Object.values(row as object)) };
  }),
}));
jest.mock('@utils/downloadPaths', () => ({
  deleteChapterFiles: jest.fn(async (manga, chapter) => void mockSizes.delete(`${manga}/${chapter}`)),
  downloadedBytes: jest.fn(async (manga, chapter) =>
    manga === undefined ? [...mockSizes.values()].reduce((a, b) => a + b, 0) : (mockSizes.get(`${manga}/${chapter}`) ?? 0)),
}));
jest.mock('@queries/manga', () => ({ mangaKeys: { chapters: () => [] } }));
jest.mock('@queries/downloads', () => ({ downloadKeys: { all: [] } }));

import { deleteReadDownloads, keepWithinLimit } from '@/library/cleanUpDownloads';
import { markChapterRead, markChaptersUnread } from '@db/queries/reader';
import { useReaderStore } from '@stores/readerStore';
import { useSettingsStore } from '@stores/settingsStore';

const GB = 1024 ** 3;
const LONG_AGO = 1000;
const kept = () => [...mockSizes.keys()].map((key) => Number(key.split('/')[1]));
const statusOf = (id: number) =>
  (mockSqlite.prepare('SELECT download_status s FROM chapter WHERE id = ?').get(id) as { s: number }).s;

/** Downloads a chapter of 1 GB. */
function add(id: number, { manga = 1, read = false, bookmark = false, downloadedAt = LONG_AGO + id, readAt = null as number | null } = {}) {
  mockSqlite
    .prepare(`INSERT INTO chapter (id, manga_id, source_url, name, read, bookmark, download_status, downloaded_at, read_at, created_at)
              VALUES (?, ?, ?, '', ?, ?, 3, ?, ?, 0)`)
    .run(id, manga, `/${id}`, Number(read), Number(bookmark), downloadedAt, readAt);
  mockSizes.set(`${manga}/${id}`, GB);
}

beforeAll(() => {
  for (const tag of Object.keys(migrationStatements).sort()) {
    mockSqlite.exec(migrationStatements[tag as keyof typeof migrationStatements]);
  }
  mockSqlite.exec(`INSERT INTO manga (id, source_id, source_url, title, smart_downloads, created_at, updated_at)
    VALUES (1,'1','/a','A',0,0,0), (2,'1','/b','Smart',1,0,0)`);
});

beforeEach(() => {
  mockSqlite.exec('DELETE FROM chapter');
  mockSizes.clear();
  useReaderStore.setState({ chapterId: null });
  useSettingsStore.setState({ deleteAfterReading: false, downloadLimitGb: 0 });
});

describe('deleting after reading', () => {
  it('deletes only what was finished since it was downloaded', async () => {
    useSettingsStore.setState({ deleteAfterReading: true });
    const later = Math.floor(Date.now() / 1000) + 60;
    add(1);
    add(2);
    add(3, { read: true }); // read before the app kept track of when
    add(4, { read: true, readAt: LONG_AGO, downloadedAt: later }); // downloaded again to reread
    add(5, { read: true, readAt: later, bookmark: true });
    await markChapterRead(2);

    await deleteReadDownloads();

    expect(kept()).toEqual([1, 3, 4, 5]);
    expect(statusOf(2)).toBe(0);
    expect(statusOf(1)).toBe(3);
  });

  it('keeps everything while it is off, except for manga with smart downloads', async () => {
    add(1);
    add(2, { manga: 2 });
    await markChapterRead(1);
    await markChapterRead(2);
    await deleteReadDownloads();
    expect(kept()).toEqual([1]);
  });

  it('leaves the open chapter alone until it is closed', async () => {
    useSettingsStore.setState({ deleteAfterReading: true });
    add(1);
    await markChapterRead(1);
    useReaderStore.getState().openChapter(1, 1);
    await deleteReadDownloads();
    expect(kept()).toEqual([1]);

    useReaderStore.getState().closeChapter(9); // the chapter before it, closing late
    await deleteReadDownloads();
    expect(kept()).toEqual([1]);

    useReaderStore.getState().closeChapter(1);
    await deleteReadDownloads();
    expect(kept()).toEqual([]);
  });

  it('forgets that a chapter was finished when it is marked as unread', async () => {
    useSettingsStore.setState({ deleteAfterReading: true });
    add(1);
    await markChapterRead(1);
    await markChaptersUnread([1]);
    await deleteReadDownloads();
    expect(kept()).toEqual([1]);
  });
});

describe('the storage limit', () => {
  const addMix = () => {
    add(1, { read: true });
    add(2);
    add(3, { read: true, readAt: LONG_AGO + 50 });
    add(4, { read: true, readAt: LONG_AGO + 50 });
    add(5, { read: true, readAt: 1 }); // downloaded again to reread
  };

  it('deletes the oldest read chapters, and no more than needed', async () => {
    addMix();
    useSettingsStore.setState({ downloadLimitGb: 3 });
    await keepWithinLimit();
    expect(kept()).toEqual([2, 4, 5]);
  });

  it('never deletes unread chapters, even above the limit', async () => {
    addMix();
    useSettingsStore.setState({ downloadLimitGb: 1 });
    await keepWithinLimit();
    expect(kept()).toEqual([2, 5]);
  });

  it('does nothing below the limit or without one', async () => {
    addMix();
    await keepWithinLimit();
    useSettingsStore.setState({ downloadLimitGb: 5 });
    await keepWithinLimit();
    expect(kept()).toHaveLength(5);
  });
});
