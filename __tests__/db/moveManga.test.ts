import { DatabaseSync } from 'node:sqlite';
import { migrationStatements } from '../../src/db/migrations/migrations';

jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
let mockSqlite: DatabaseSync;
// The app's own driver, because the move depends on how its transactions behave.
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

import { moveManga } from '@db/queries/moveManga';

const all = (sql: string) => mockSqlite.prepare(sql).all().map((row) => ({ ...row }));
const dump = () => ['manga', 'chapter', 'history', 'manga_category'].map((table) => all(`SELECT * FROM ${table}`));

/** Manga 1 is in the library with progress. Manga 2 is the same one on another source. */
beforeEach(() => {
  mockSqlite = new DatabaseSync(':memory:');
  for (const tag of Object.keys(migrationStatements).sort()) {
    mockSqlite.exec(migrationStatements[tag as keyof typeof migrationStatements]);
  }
  mockSqlite.exec(`
    INSERT INTO manga (id, source_id, source_url, title, in_library, library_added_at, smart_downloads, last_read_chapter_id, last_read_page, failing_since, failed_at, created_at, updated_at)
      VALUES (1,'dead','/a','A',1,500,1,13,8,10,20,0,0), (2,'new','/a','A',0,NULL,0,NULL,0,NULL,NULL,0,0);
    INSERT INTO chapter (id, manga_id, source_url, name, chapter_number, scanlator, read, read_at, last_page_read, bookmark, download_status, created_at) VALUES
      (11,1,'/1','Ch 1',1,NULL,1,100,19,1,3,0), (12,1,'/2','Ch 2',2,NULL,1,200,0,0,0,0), (13,1,'/3','Ch 3',3,'B',0,NULL,8,0,0,0), (14,1,'/4','Ch 4',4,NULL,0,NULL,0,0,0,0),
      (21,2,'/x1','1',1,NULL,0,NULL,0,0,0,0), (23,2,'/x3','3',3,'A',0,NULL,0,0,0,0), (24,2,'/x3b','3',3,'B',0,NULL,0,0,0,0), (25,2,'/x5','5',5,NULL,0,NULL,0,0,0,0);
    INSERT INTO history (id, chapter_id, manga_id, read_at) VALUES (1,11,1,100), (2,12,1,200), (3,13,1,300);
    INSERT INTO category (id, name, created_at) VALUES (1,'Now',0), (2,'Later',0);
    INSERT INTO manga_category VALUES (1,1), (1,2), (2,2);`);
});

it('takes progress, history, buckets and the place in the library along', () => {
  moveManga(1, 2);

  expect(all('SELECT id, in_library, library_added_at, smart_downloads, last_read_chapter_id, last_read_page, failing_since FROM manga')).toEqual([
    { id: 1, in_library: 0, library_added_at: null, smart_downloads: 0, last_read_chapter_id: 13, last_read_page: 8, failing_since: null },
    { id: 2, in_library: 1, library_added_at: 500, smart_downloads: 1, last_read_chapter_id: 24, last_read_page: 8, failing_since: null },
  ]);
  expect(all('SELECT id, read, read_at, last_page_read, bookmark FROM chapter WHERE manga_id = 2 ORDER BY id')).toEqual([
    { id: 21, read: 1, read_at: 100, last_page_read: 19, bookmark: 1 },
    { id: 23, read: 0, read_at: null, last_page_read: 0, bookmark: 0 },
    { id: 24, read: 0, read_at: null, last_page_read: 8, bookmark: 0 },
    { id: 25, read: 0, read_at: null, last_page_read: 0, bookmark: 0 },
  ]);
  // Chapter 2 is not on the other source, so its entry stays where it can be found.
  expect(all('SELECT chapter_id, manga_id, read_at FROM history ORDER BY id')).toEqual([
    { chapter_id: 21, manga_id: 2, read_at: 100 }, { chapter_id: 12, manga_id: 1, read_at: 200 }, { chapter_id: 24, manga_id: 2, read_at: 300 },
  ]);
  expect(all('SELECT * FROM manga_category ORDER BY category_id')).toEqual([{ manga_id: 2, category_id: 1 }, { manga_id: 2, category_id: 2 }]);
  // The downloads of the old one are left alone.
  expect(all('SELECT download_status FROM chapter WHERE id IN (11, 21)')).toEqual([{ download_status: 3 }, { download_status: 0 }]);
});

it('combines progress with what was already read there, with one history entry for each chapter', () => {
  mockSqlite.exec(`
    UPDATE chapter SET read = 1, read_at = 900, last_page_read = 25 WHERE id = 21;
    UPDATE chapter SET read = 1, read_at = 50 WHERE id = 25;
    INSERT INTO history (id, chapter_id, manga_id, read_at) VALUES (9,21,2,900);`);
  moveManga(1, 2);
  expect(all('SELECT read, read_at, last_page_read FROM chapter WHERE id IN (21, 25)')).toEqual([
    { read: 1, read_at: 900, last_page_read: 25 }, { read: 1, read_at: 50, last_page_read: 0 },
  ]);
  expect(all('SELECT id, read_at FROM history WHERE chapter_id = 21')).toEqual([{ id: 9, read_at: 900 }]);
  expect(all('SELECT id FROM history WHERE id = 1')).toEqual([]);
});

it('continues before the last chapter when that one is not there', () => {
  mockSqlite.exec('UPDATE manga SET last_read_chapter_id = 12 WHERE id = 1');
  moveManga(1, 2);
  expect(all('SELECT last_read_chapter_id, last_read_page FROM manga WHERE id = 2')).toEqual([{ last_read_chapter_id: 21, last_read_page: 0 }]);
});

it('changes nothing when it fails halfway', () => {
  mockSqlite.exec("CREATE TRIGGER full BEFORE INSERT ON manga_category BEGIN SELECT RAISE(ABORT, 'disk full'); END;");
  const before = dump();
  expect(() => moveManga(1, 2)).toThrow();
  expect(dump()).toEqual(before);
});
