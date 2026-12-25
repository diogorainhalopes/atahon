import { DatabaseSync } from 'node:sqlite';
import { migrationStatements } from '../../src/db/migrations/migrations';
import type { SChapter } from '@/types/extensions';

const mockSqlite = new DatabaseSync(':memory:');
jest.mock('@db/client', () => ({
  db: jest.requireActual<typeof import('drizzle-orm/sqlite-proxy')>('drizzle-orm/sqlite-proxy').drizzle(async (query, params, method) => {
    const statement = mockSqlite.prepare(query);
    if (method === 'run') return { rows: [statement.run(...params)] };
    return { rows: statement.all(...params).map((row) => Object.values(row as object)) };
  }),
}));

import { upsertChaptersFromSource } from '@db/queries/manga';
import { getAdjacentChapters, getChaptersForManga, getKnownChapter } from '@db/queries/reader';

const fromSource = (over: Partial<SChapter>): SChapter => ({
  url: '/c/1', name: 'Chapter 1', date_upload: 1_000_000, chapter_number: 1, ...over,
});

beforeAll(() => {
  for (const tag of Object.keys(migrationStatements).sort()) {
    mockSqlite.exec(migrationStatements[tag as keyof typeof migrationStatements]);
  }
  mockSqlite.exec(
    "INSERT INTO manga (id, source_id, source_url, title, created_at, updated_at) VALUES (1, '1', '/a', 'A', 0, 0);",
  );
});

it('refreshes what the source says and keeps what the reader did', async () => {
  const [added] = await upsertChaptersFromSource(1, [fromSource({ memo: '{"id":1}' })]);
  mockSqlite.exec('UPDATE chapter SET read = 1, last_page_read = 7, bookmark = 1, download_status = 3');

  const news = await upsertChaptersFromSource(1, [
    fromSource({ name: 'Chapter 1: Start', chapter_number: 1.5, scanlator: 'Team', date_upload: 2_000_000, memo: '{"id":2}' }),
    fromSource({ url: '/c/2', name: 'Extra', chapter_number: -2 }),
  ]);

  expect(news.map((c) => c.name)).toEqual(['Extra']);
  expect(news[0].chapterNumber).toBeNull();
  expect(mockSqlite.prepare('SELECT * FROM chapter WHERE id = ?').get(added.id)).toMatchObject({
    name: 'Chapter 1: Start', chapter_number: 1.5, scanlator: 'Team', upload_date: 2000, memo: '{"id":2}',
    read: 1, last_page_read: 7, bookmark: 1, download_status: 3,
  });
});

it('gives a source back the memo it attached', async () => {
  await upsertChaptersFromSource(1, [fromSource({ url: '/c/3', memo: '{"key":"x"}' })]);
  const { id } = mockSqlite.prepare("SELECT id FROM chapter WHERE source_url = '/c/3'").get() as { id: number };
  expect(await getKnownChapter(id)).toMatchObject({ url: '/c/3', memo: '{"key":"x"}' });
});

it("follows the source's order, also for chapters added or renumbered later", async () => {
  mockSqlite.exec("INSERT INTO manga (id, source_id, source_url, title, created_at, updated_at) VALUES (2, '1', '/b', 'B', 0, 0);");
  const list = (...names: string[]) => names.map((name) => fromSource({ url: `/b/${name}`, name, chapter_number: -1 }));
  await upsertChaptersFromSource(2, list('S1 Chapter 2', 'S1 Chapter 1', 'Prologue'));
  await upsertChaptersFromSource(2, list('S2 Chapter 1', 'Extra', 'S1 Chapter 2', 'S1 Chapter 1', 'Prologue'));

  const saved = await getChaptersForManga(2);
  expect(saved.map((c) => c.name)).toEqual(['S2 Chapter 1', 'Extra', 'S1 Chapter 2', 'S1 Chapter 1', 'Prologue']);
  expect(saved.map((c) => c.chapterNumber)).toEqual([1, null, 2, 1, null]);
  const { prev, next } = await getAdjacentChapters(2, saved[2].id);
  expect([prev?.name, next?.name]).toEqual(['S1 Chapter 1', 'Extra']);
});
