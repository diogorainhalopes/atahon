import { DatabaseSync } from 'node:sqlite';
import { migrationStatements } from '../../src/db/migrations/migrations';
import type { SChapter } from '@/types/extensions';

const mockSqlite = new DatabaseSync(':memory:');
jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
// The app's own driver, because saving depends on how its transactions behave.
jest.mock('@db/client', () => ({
  db: jest.requireActual<typeof import('drizzle-orm/expo-sqlite')>('drizzle-orm/expo-sqlite').drizzle({
    prepareSync: (sql: string) => ({
      executeSync: (params: never[]) => mockSqlite.prepare(sql).run(...params),
      executeForRawResultSync: (params: never[]) => {
        const rows = mockSqlite.prepare(sql).all(...params).map((row) => Object.values(row as object));
        return { getAllSync: () => rows, getFirstSync: () => rows[0] };
      },
    }),
  } as never),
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

describe('writing only what changed', () => {
  const list = (...urls: string[]) => urls.map((url) => fromSource({ url: `/d/${url}`, name: `Chapter ${url}`, chapter_number: Number(url) }));
  const writes = () => (mockSqlite.prepare('SELECT total_changes() AS n').get() as { n: number }).n;
  const writesOf = async (chapters: SChapter[]) => {
    const before = writes();
    const news = await upsertChaptersFromSource(3, chapters);
    return { written: writes() - before, news: news.map((c) => c.name) };
  };

  beforeEach(async () => {
    mockSqlite.exec("DELETE FROM manga WHERE id = 3; INSERT INTO manga (id, source_id, source_url, title, created_at, updated_at) VALUES (3, '1', '/d', 'D', 0, 0);");
    await upsertChaptersFromSource(3, list('3', '2', '1'));
  });

  it('writes nothing for the same list', async () => {
    expect(await writesOf(list('3', '2', '1'))).toEqual({ written: 0, news: [] });
  });

  it('writes a new chapter without the others', async () => {
    expect(await writesOf(list('4', '3', '2', '1'))).toEqual({ written: 1, news: ['Chapter 4'] });
  });

  it.each([
    { name: 'Renamed' }, { chapter_number: 1.5 }, { volume_number: 2 }, { scanlator: 'Team' }, { date_upload: 5_000_000 }, { memo: '{"id":9}' },
  ])('writes only the chapter that changed: %p', async (change) => {
    const [three, two, one] = list('3', '2', '1');
    expect(await writesOf([three, { ...two, ...change }, one])).toEqual({ written: 1, news: [] });
  });

  it('moves the newer chapters down when the source removes one', async () => {
    expect((await writesOf(list('3', '1'))).written).toBe(1);
    expect((await getChaptersForManga(3)).map((c) => c.name).filter((name) => name !== 'Chapter 2')).toEqual(['Chapter 3', 'Chapter 1']);
  });

  it('saves a chapter that is listed twice once, as the source last gave it', async () => {
    const [four, three] = list('4', '3');
    expect((await writesOf([four, three, { ...four, name: 'Again' }])).news).toEqual(['Again']);
  });

  it('saves nothing when a part of a long list fails', async () => {
    const many = Array.from({ length: 120 }, (_, i) => fromSource({ url: `/d/new/${i}` }));
    many[110] = { ...many[110], name: null as never };
    await expect(upsertChaptersFromSource(3, many)).rejects.toThrow();
    expect(await getChaptersForManga(3)).toHaveLength(3);
  });
});
