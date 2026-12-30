import { DatabaseSync } from 'node:sqlite';
import { QueryClient, InfiniteQueryObserver } from '@tanstack/react-query';
import { migrationStatements } from '../../src/db/migrations/migrations';

const mockSqlite = new DatabaseSync(':memory:');
const mockPlans: string[] = [];
/** As arrays, because the query selects several columns called `id` and `name`. */
function mockRows(query: string, params: string[]) {
  mockPlans.push(
    mockSqlite.prepare(`EXPLAIN QUERY PLAN ${query}`).all(...params).map((step) => String(step.detail)).join('\n'),
  );
  const statement = mockSqlite.prepare(query);
  statement.setReturnArrays(true);
  return statement.all(...params) as unknown[];
}
jest.mock('@db/client', () => ({
  db: jest.requireActual<typeof import('drizzle-orm/sqlite-proxy')>('drizzle-orm/sqlite-proxy').drizzle(async (query, params) => ({
    rows: mockRows(query, params),
  })),
}));

import { getLibraryChapterCounts, getLibraryManga, getLibraryUpdates } from '@db/queries/manga';
import { getReadingHistory, upsertHistory } from '@db/queries/reader';
import { PAGE_SIZE, pagedOptions } from '@queries/paged';

beforeAll(() => {
  for (const tag of Object.keys(migrationStatements).sort()) {
    mockSqlite.exec(migrationStatements[tag as keyof typeof migrationStatements]);
  }
  mockSqlite.exec(`
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10)
      INSERT INTO manga (id, source_id, source_url, title, in_library, created_at, updated_at)
      SELECT i, '1', '/' || i, 'M' || i, i < 10, 0, 0 FROM n;
    WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 999)
      INSERT INTO chapter (id, manga_id, source_url, name, chapter_number, upload_date, created_at)
      SELECT i + 1, i % 10 + 1, '/' || i, 'C' || i, i, i / 7, 0 FROM n;
    INSERT INTO history (chapter_id, manga_id, read_at) SELECT id, manga_id, id / 7 FROM chapter;`);
});
beforeEach(() => { mockPlans.length = 0; });

async function readAll<T>(read: (limit: number, offset: number) => Promise<T[]>): Promise<T[]> {
  const all: T[] = [];
  for (let page = await read(70, 0); page.length > 0; page = await read(70, all.length)) all.push(...page);
  return all;
}

it('finds a manga by source, and history by chapter, without scanning', async () => {
  const plan = mockSqlite
    .prepare("EXPLAIN QUERY PLAN SELECT * FROM manga WHERE source_id = '1' AND source_url = '/a'")
    .all();
  expect(plan[0].detail).toContain('USING INDEX manga_source');

  await upsertHistory(1, 1);
  expect(mockPlans[0]).toContain('INDEX history_chapter');
});

it('reads Updates in order from an index, one page at a time', async () => {
  const all = await readAll(getLibraryUpdates);
  expect(mockPlans[0]).toContain('SCAN chapter USING INDEX chapter_upload');
  expect(mockPlans[0]).not.toContain('TEMP B-TREE FOR ORDER BY');
  expect(all).toHaveLength(900); // the last manga is not in the library
  expect(all).toEqual(await getLibraryUpdates(10_000, 0));
  expect(all[0].chapterName).toBe('C998');
});

it('reads History in order from an index, one page at a time', async () => {
  const all = await readAll(getReadingHistory);
  expect(mockPlans[0]).toContain('SCAN history USING INDEX history_read_at');
  expect(new Set(all.map((entry) => entry.historyId)).size).toBe(1000);
  expect(all).toEqual(await getReadingHistory(10_000, 0));
});

it('shows a row once when it moves between pages', async () => {
  let rows = Array.from({ length: PAGE_SIZE + 10 }, (_, id) => ({ id }));
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const list = new InfiniteQueryObserver(
    client,
    pagedOptions(['rows'], async (limit, offset) => rows.slice(offset, offset + limit), (row) => row.id),
  );
  const stop = list.subscribe(() => {});
  await list.refetch();
  expect(list.getCurrentResult().data).toHaveLength(PAGE_SIZE);

  rows = [{ id: 1000 }, ...rows]; // pushes the last row of page 1 onto page 2
  const { data, hasNextPage } = await list.fetchNextPage();
  expect(data?.map((row) => row.id)).toEqual(Array.from({ length: PAGE_SIZE + 10 }, (_, id) => id));
  expect(hasNextPage).toBe(false);
  stop();
  client.clear();
});

it('counts what was read in the library from an index alone', async () => {
  mockSqlite.exec('UPDATE chapter SET read = 1 WHERE manga_id = 2 AND id <= 500');
  const counts = await getLibraryChapterCounts();
  expect(mockPlans[0]).toContain('USING COVERING INDEX chapter_read');
  expect(mockPlans[0]).not.toContain('TEMP B-TREE');
  expect(Object.keys(counts)).toHaveLength(9); // the last manga is not in the library
  expect(counts[2]).toEqual({ mangaId: 2, total: 100, readCount: 50 });

  mockSqlite.exec('UPDATE chapter SET read = 1 WHERE manga_id = 2');
  expect((await getLibraryChapterCounts())[2].readCount).toBe(100);
});

it('reads the library without the texts that only the manga screen shows', async () => {
  const [first] = await getLibraryManga();
  expect(first).toMatchObject({ sourceId: '1', title: expect.any(String), smartDownloads: false, failingSince: null });
  expect(first).not.toHaveProperty('description');
  expect(first).not.toHaveProperty('memo');
});
