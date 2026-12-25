import { DatabaseSync } from 'node:sqlite';
import { migrationStatements } from '../../src/db/migrations/migrations';

const mockSqlite = new DatabaseSync(':memory:');
jest.mock('@db/client', () => ({
  db: jest.requireActual<typeof import('drizzle-orm/sqlite-proxy')>('drizzle-orm/sqlite-proxy').drizzle(async (query, params, method) => {
    const statement = mockSqlite.prepare(query);
    if (method === 'run') return { rows: [statement.run(...params)] };
    return { rows: statement.all(...params).map((row) => Object.values(row as object)) };
  }),
}));
jest.mock('@utils/downloadPaths', () => ({ deleteMangaFiles: jest.fn(async () => {}) }));
jest.mock('@utils/downloadWorker', () => ({ startWorker: jest.fn() }));
jest.mock('@queries/manga', () => ({ mangaKeys: {} }));

import { countDownloads } from '@db/queries/downloads';
import { deleteMangaDownloads } from '@queries/downloads';
import { useDownloadStore } from '@stores/downloadStore';
import { deleteMangaFiles } from '@utils/downloadPaths';

it('stops and deletes the downloads of one manga only', async () => {
  for (const tag of Object.keys(migrationStatements).sort()) {
    mockSqlite.exec(migrationStatements[tag as keyof typeof migrationStatements]);
  }
  mockSqlite.exec(`
    INSERT INTO manga (id, source_id, source_url, title, created_at, updated_at) VALUES (1,'1','/a','A',0,0), (2,'1','/b','B',0,0);
    INSERT INTO chapter (id, manga_id, source_url, name, read, download_status, created_at) VALUES
      (1,1,'/1','done',1,3,0), (2,1,'/2','running',0,2,0), (3,1,'/3','queued',0,1,0), (4,1,'/4','none',0,0,0), (5,2,'/5','other',0,3,0);
    INSERT INTO download_queue (chapter_id, manga_id, added_at) VALUES (2,1,0), (3,1,0);`);
  const store = useDownloadStore.getState();
  for (const id of [2, 3]) {
    store.enqueue({ id, chapterId: id, mangaId: 1, mangaTitle: 'A', chapterName: '', sourceId: '1', chapterUrl: '' });
  }
  store.updateStatus(2, 'downloading');
  expect(await countDownloads([1])).toBe(3);
  expect(await countDownloads([1, 2])).toBe(4);

  await deleteMangaDownloads(1);

  expect(deleteMangaFiles).toHaveBeenCalledWith(1);
  expect(await countDownloads([1])).toBe(0);
  expect(await countDownloads([2])).toBe(1);
  expect(mockSqlite.prepare('SELECT count(*) n FROM download_queue').get()).toEqual({ n: 0 });
  expect(mockSqlite.prepare('SELECT read FROM chapter WHERE id = 1').get()).toEqual({ read: 1 });
  expect(useDownloadStore.getState().queue).toEqual([]);
  // A mark on the queued one would cancel it when it is downloaded again.
  expect([...useDownloadStore.getState().cancelledChapterIds]).toEqual([2]);
});
