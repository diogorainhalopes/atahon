import { DatabaseSync } from 'node:sqlite';
import { migrationStatements } from '../../src/db/migrations/migrations';

const mockSqlite = new DatabaseSync(':memory:');
/** As arrays, because the query selects several columns called `id` and `name`. */
function mockRows(query: string, params: string[]) {
  const statement = mockSqlite.prepare(query);
  statement.setReturnArrays(true);
  return statement.all(...params) as unknown[];
}
jest.mock('@db/client', () => ({
  db: jest.requireActual<typeof import('drizzle-orm/sqlite-proxy')>('drizzle-orm/sqlite-proxy').drizzle(async (query, params) => ({
    rows: mockRows(query, params),
  })),
}));

import { getContinueReading } from '@db/queries/reader';

beforeAll(() => {
  for (const tag of Object.keys(migrationStatements).sort()) {
    mockSqlite.exec(migrationStatements[tag as keyof typeof migrationStatements]);
  }
  mockSqlite.exec(`
    INSERT INTO manga (id, source_id, source_url, title, in_library, created_at, updated_at) VALUES
      (1,'1','/a','A',1,0,0), (2,'1','/b','B',1,0,0), (3,'1','/c','C',0,0,0);
    INSERT INTO chapter (id, manga_id, source_url, name, source_order, read, last_page_read, created_at) VALUES
      (1,1,'/1','A1',1,1,9,0), (2,1,'/2','A2',2,0,0,0), (3,2,'/3','B1',1,1,9,0), (4,3,'/4','C1',1,0,2,0);
    INSERT INTO history (chapter_id, manga_id, read_at) VALUES (1,1,10), (3,2,20), (4,3,30);`);
});

it('goes on with the next chapter, and passes over what is finished or not in the library', async () => {
  expect(await getContinueReading()).toMatchObject({ mangaId: 1, chapterId: 2, chapterName: 'A2', page: 0 });
});

it('goes back to a chapter that was not finished', async () => {
  mockSqlite.exec('UPDATE chapter SET read = 0, last_page_read = 4 WHERE id = 3');
  expect(await getContinueReading()).toMatchObject({ mangaId: 2, chapterId: 3, page: 4 });
});
