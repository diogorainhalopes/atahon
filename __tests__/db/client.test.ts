import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const folder = mkdtempSync(join(tmpdir(), 'atahon-'));
// A file, because a database in memory has no WAL.
const mockSqlite = new DatabaseSync(join(folder, 'test.db'));
jest.mock('expo-sqlite', () => ({ openDatabaseSync: () => ({ execSync: (sql: string) => mockSqlite.exec(sql) }) }));
jest.mock('../../src/db/migrate', () => ({ applyMigrations: jest.fn() }));

import { runMigrations } from '@db/client';

afterAll(() => {
  mockSqlite.close();
  rmSync(folder, { recursive: true });
});

it('does not wait for the disk at every save', () => {
  runMigrations();
  expect(mockSqlite.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'wal' });
  expect(mockSqlite.prepare('PRAGMA synchronous').get()).toEqual({ synchronous: 1 }); // NORMAL
});
