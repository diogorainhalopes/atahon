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
  downloadedBytes: jest.fn(async (manga, chapter) =>
    manga === undefined ? [...mockSizes.values()].reduce((a, b) => a + b, 0) : (mockSizes.get(`${manga}/${chapter}`) ?? 0)),
}));
jest.mock('@queries/manga', () => ({ mangaKeys: { chapters: () => [] } }));
jest.mock('@queries/downloads', () => ({ downloadKeys: { all: [] } }));

import { checkSpace } from '@/library/downloadSpace';
import { useDownloadStore, type DownloadItem } from '@stores/downloadStore';
import { useSettingsStore } from '@stores/settingsStore';

const GB = 1024 ** 3;
const wanted = (count: number, mangaId = 1) => Array.from({ length: count }, (_, i) => ({ chapterId: 100 + i, mangaId }));
const queued = (chapterId: number, progress = 0, status: DownloadItem['status'] = 'queued') =>
  ({ chapterId, mangaId: 1, progress, status }) as DownloadItem;

function add(id: number, size: number, { manga = 1, read = false } = {}) {
  mockSqlite
    .prepare(`INSERT INTO chapter (id, manga_id, source_url, name, read, download_status, downloaded_at, created_at)
              VALUES (?, ?, ?, '', ?, 3, ?, 0)`)
    .run(id, manga, `/${id}`, Number(read), id);
  mockSizes.set(`${manga}/${id}`, size);
}

beforeAll(() => {
  for (const tag of Object.keys(migrationStatements).sort()) {
    mockSqlite.exec(migrationStatements[tag as keyof typeof migrationStatements]);
  }
  mockSqlite.exec(`INSERT INTO manga (id, source_id, source_url, title, created_at, updated_at)
    VALUES (1,'1','/a','A',0,0), (2,'1','/b','B',0,0)`);
});

beforeEach(() => {
  mockSqlite.exec('DELETE FROM chapter');
  mockSizes.clear();
  useDownloadStore.setState({ queue: [] });
  useSettingsStore.setState({ downloadLimitGb: 5, compressDownloads: true });
});

it('says nothing without a limit', async () => {
  useSettingsStore.setState({ downloadLimitGb: 0 });
  add(1, 9 * GB);
  expect(await checkSpace(wanted(50))).toBeNull();
});

it('warns only when the chapters do not fit', async () => {
  add(1, GB);
  expect(await checkSpace(wanted(4))).toBeNull();
  expect(await checkSpace(wanted(5))).toEqual({ expected: 6 * GB, limit: 5 * GB, deletesRead: false });
});

it('goes by chapters of the same manga, and by the others when it has none', async () => {
  add(1, GB);
  add(2, 0.1 * GB, { manga: 2 });
  expect(await checkSpace(wanted(10, 2))).toBeNull();
  mockSqlite.exec('DELETE FROM chapter WHERE id = 2');
  expect((await checkSpace(wanted(10, 2)))?.expected).toBeCloseTo(11.1 * GB, -3);
});

it('counts what the queue still has to download, and nothing twice', async () => {
  add(1, GB);
  useDownloadStore.setState({
    queue: [queued(50), queued(51, 0.5, 'downloading'), queued(100), queued(52, 0, 'error'), queued(1, 1, 'completed')],
  });
  // 1 there + 2.5 in the queue + 1 new, because chapter 100 is in the queue already
  expect(await checkSpace(wanted(2))).toBeNull();
  expect((await checkSpace(wanted(3)))?.expected).toBe(5.5 * GB);
});

it('guesses a size before anything was downloaded', async () => {
  expect(await checkSpace(wanted(100))).toBeNull();
  expect(await checkSpace(wanted(500))).not.toBeNull();
});

it('says when read chapters will be deleted', async () => {
  add(1, 5 * GB, { read: true });
  expect((await checkSpace(wanted(1)))?.deletesRead).toBe(true);
});
