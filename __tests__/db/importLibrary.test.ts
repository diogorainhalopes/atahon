import { DatabaseSync } from 'node:sqlite';
import { migrationStatements } from '../../src/db/migrations/migrations';

jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
let mockSqlite: DatabaseSync;
// The app's own driver, because the import depends on how its transactions behave.
jest.mock('@db/client', () => ({
  db: jest.requireActual<typeof import('drizzle-orm/expo-sqlite')>('drizzle-orm/expo-sqlite').drizzle({
    prepareSync: (sql: string) => ({
      executeSync: (params: never[]) => {
        const statement = mockSqlite.prepare(sql);
        if (statement.columns().length === 0) return statement.run(...params);
        const rows = statement.all(...params);
        return { getAllSync: () => rows, getFirstSync: () => rows[0] };
      },
      executeForRawResultSync: (params: never[]) => {
        const rows = mockSqlite.prepare(sql).all(...params).map((row) => Object.values(row as object));
        return { getAllSync: () => rows, getFirstSync: () => rows[0] };
      },
    }),
  } as never),
}));

import { importLibrary, readLibrary } from '@db/queries/transfer';
import type { LibraryFile } from '@/transfer/format';
import { isKept, planImport } from '@/transfer/plan';

const all = (sql: string) => mockSqlite.prepare(sql).all().map((row) => ({ ...row }));
const run = (sql: string) => mockSqlite.exec(sql);
const dump = () => ['manga', 'chapter', 'history', 'category', 'manga_category', 'download_queue'].map((table) => all(`SELECT * FROM ${table}`));

function emptyDevice() {
  mockSqlite = new DatabaseSync(':memory:');
  run('PRAGMA foreign_keys = ON');
  for (const tag of Object.keys(migrationStatements).sort()) run(migrationStatements[tag as keyof typeof migrationStatements]);
}

/** What the current device would export. */
function exported(): LibraryFile {
  const { manga, buckets } = readLibrary();
  return {
    app: 'atahon', version: 1, device: 'Other', exportedAt: 1, buckets, repos: [], extensions: [],
    manga: manga.filter(isKept).map(({ id: _i, chapters, ...m }) => ({
      ...m,
      chapters: chapters.map(({ id: _c, downloaded: _d, ...c }) => c),
    })),
  };
}

/** The other device: A has progress, B was read but is not in the library, C was only looked at. */
function otherDevice(): LibraryFile {
  emptyDevice();
  run(`
    INSERT INTO category (id, name, "order", created_at) VALUES (4,'Best',0,10), (5,'Later',0,20);
    INSERT INTO manga (id, source_id, source_url, title, in_library, library_added_at, smart_downloads, last_read_chapter_id, last_read_page, created_at, updated_at)
      VALUES (7,'s','/a','A 🍙 "x"',1,500,1,72,8,0,0), (8,'s','/b','B',0,NULL,0,81,0,0,0), (9,'s','/c','C',0,NULL,0,NULL,0,0,0);
    INSERT INTO chapter (id, manga_id, source_url, name, chapter_number, source_order, read, read_at, last_page_read, bookmark, created_at)
      VALUES (71,7,'/a1','1',1,1,1,100,20,0,0), (72,7,'/a2','2',2,2,0,NULL,8,1,0), (81,8,'/b1','1',1,1,1,50,9,0,0), (91,9,'/c1','1',1,1,0,NULL,0,0,0);
    INSERT INTO history (chapter_id, manga_id, read_at) VALUES (71,7,100), (72,7,300), (81,8,50);
    INSERT INTO manga_category (manga_id, category_id) VALUES (7,4), (7,5);`);
  return exported();
}

/** This device: A with other progress and a download, and D, which the other one does not have. */
function thisDevice() {
  emptyDevice();
  run(`
    INSERT INTO category (id, name, "order", created_at) VALUES (1,'Mine',0,5), (2,'Best',0,6);
    INSERT INTO manga (id, source_id, source_url, title, in_library, library_added_at, smart_downloads, last_read_chapter_id, last_read_page, created_at, updated_at)
      VALUES (1,'s','/a','A',1,400,0,13,2,0,0), (2,'s','/d','D',1,410,1,NULL,0,0,0);
    INSERT INTO chapter (id, manga_id, source_url, name, chapter_number, source_order, read, read_at, last_page_read, bookmark, download_status, created_at)
      VALUES (11,1,'/a1','1',1,1,0,NULL,30,1,3,0), (13,1,'/a3','3',3,3,1,200,2,0,0,0), (21,2,'/d1','1',1,1,1,60,0,0,3,0);
    INSERT INTO history (chapter_id, manga_id, read_at) VALUES (11,1,90), (13,1,200), (21,2,60);
    INSERT INTO manga_category (manga_id, category_id) VALUES (1,1), (2,2);`);
}

it('brings the whole library to an empty device, without starting downloads', () => {
  const file = otherDevice();
  expect(file.manga.map((m) => m.url)).toEqual(['/a', '/b']);
  emptyDevice();
  const { summary } = importLibrary(file, 'add');
  expect(summary).toMatchObject({ mangaAdded: 1, chaptersRead: 2, chaptersMoved: 1, bucketsAdded: 2 });
  const expected = { ...file, manga: file.manga.map((m) => ({ ...m, smartDownloads: false })) };
  expect({ ...exported(), buckets: [] }).toEqual({ ...expected, buckets: [] });
  expect(all('SELECT name FROM category ORDER BY created_at, id')).toEqual([{ name: 'Best' }, { name: 'Later' }]);
});

it('adds without taking anything away', () => {
  const file = otherDevice();
  thisDevice();
  importLibrary(file, 'add');
  expect(all('SELECT source_url, read, read_at, last_page_read, bookmark, download_status FROM chapter WHERE manga_id = 1 ORDER BY source_url')).toEqual([
    { source_url: '/a1', read: 1, read_at: 100, last_page_read: 30, bookmark: 1, download_status: 3 },
    { source_url: '/a2', read: 0, read_at: null, last_page_read: 8, bookmark: 1, download_status: 0 },
    { source_url: '/a3', read: 1, read_at: 200, last_page_read: 2, bookmark: 0, download_status: 0 },
  ]);
  // Continue goes to the chapter that was opened last, which was on the other device.
  expect(all('SELECT c.source_url, m.last_read_page, m.title, m.library_added_at FROM manga m JOIN chapter c ON c.id = m.last_read_chapter_id WHERE m.id = 1')).toEqual([
    { source_url: '/a2', last_read_page: 8, title: 'A', library_added_at: 400 },
  ]);
  expect(all('SELECT c.source_url, h.read_at FROM history h JOIN chapter c ON c.id = h.chapter_id ORDER BY h.read_at')).toEqual([
    { source_url: '/b1', read_at: 50 }, { source_url: '/d1', read_at: 60 }, { source_url: '/a1', read_at: 100 }, { source_url: '/a3', read_at: 200 }, { source_url: '/a2', read_at: 300 },
  ]);
  expect(all('SELECT name FROM category JOIN manga_category ON category_id = id WHERE manga_id = 1 ORDER BY id')).toEqual([{ name: 'Mine' }, { name: 'Best' }, { name: 'Later' }]);
  expect(all('SELECT in_library, smart_downloads FROM manga WHERE id = 2')).toEqual([{ in_library: 1, smart_downloads: 1 }]);
});

it.each(['add', 'replace'] as const)('changes nothing the second time: %s', (mode) => {
  const file = otherDevice();
  thisDevice();
  importLibrary(file, mode);
  const before = dump();
  expect(planImport(readLibrary(), file, mode).summary.changes).toBe(false);
  importLibrary(file, mode);
  expect(dump()).toEqual(before);
});

it('replaces the library, and keeps the downloads of manga that are in both', () => {
  const file = otherDevice();
  thisDevice();
  const { removeManga, summary } = importLibrary(file, 'replace');
  expect(removeManga).toEqual([2]);
  expect(summary).toMatchObject({ mangaAdded: 0, mangaRemoved: 1, chaptersRead: 2, chaptersUnread: 1, bucketsAdded: 1, bucketsRemoved: 1, downloadsDeleted: 1 });
  expect(all('SELECT id, read, last_page_read, download_status FROM chapter WHERE manga_id = 1 ORDER BY source_url')).toEqual([
    { id: 11, read: 1, last_page_read: 20, download_status: 3 },
    { id: expect.any(Number), read: 0, last_page_read: 8, download_status: 0 },
    { id: 13, read: 0, last_page_read: 0, download_status: 0 },
  ]);
  expect(all('SELECT source_url FROM manga ORDER BY source_url')).toEqual([{ source_url: '/a' }, { source_url: '/b' }]);
  expect(all('SELECT name FROM category ORDER BY created_at')).toEqual([{ name: 'Best' }, { name: 'Later' }]);
});

it('undoes a replace with the copy from before it', () => {
  const file = otherDevice();
  thisDevice();
  const copy = exported();
  importLibrary(file, 'replace');
  importLibrary(copy, 'undo');
  const sorted = (f: LibraryFile) => f.manga.map((m) => ({ ...m, chapters: m.chapters.filter((c) => c.url !== '/a2') })).sort((a, b) => a.url.localeCompare(b.url));
  // Chapter 2 came with the file. It stays in the list, unread.
  expect(sorted(exported())).toEqual(sorted(copy));
  expect(exported().manga[0].chapters.find((c) => c.url === '/a2')).toMatchObject({ read: false, page: 0, bookmark: false, openedAt: null });
});

it.each(['add', 'replace'] as const)('changes nothing when it fails halfway: %s', (mode) => {
  const file = otherDevice();
  thisDevice();
  run("CREATE TRIGGER full BEFORE INSERT ON history WHEN NEW.read_at = 300 BEGIN SELECT RAISE(ABORT, 'disk full'); END;");
  const before = dump();
  expect(() => importLibrary(file, mode)).toThrow();
  expect(dump()).toEqual(before);
});

it('imports nothing into nothing', () => {
  emptyDevice();
  expect(importLibrary(exported(), 'replace').summary.changes).toBe(false);
});

it('handles 60,000 chapters', () => {
  const file = otherDevice();
  const [first] = file.manga;
  const many = Array.from({ length: 300 }, (_, m) => ({
    ...first, url: `/m${m}`, chapters: Array.from({ length: 200 }, (_u, c) => ({ ...first.chapters[0], url: `/m${m}/${c}` })),
  }));
  emptyDevice();
  importLibrary({ ...file, manga: many }, 'add');
  expect(all('SELECT (SELECT count(*) FROM chapter) AS chapters, (SELECT count(*) FROM history) AS history')).toEqual([{ chapters: 60000, history: 60000 }]);
});
