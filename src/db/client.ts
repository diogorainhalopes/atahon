import { drizzle } from 'drizzle-orm/expo-sqlite';
import { backupDatabaseSync, openDatabaseSync } from 'expo-sqlite';
import { Logger } from '@utils/logger';
import * as schema from './schema';
import { applyMigrations } from './migrate';
import { migrationStatements } from './migrations/migrations';

const BACKUP_NAME = 'atahon-before-migration.db';

const expo = openDatabaseSync('atahon.db', { enableChangeListener: true });

export const db = drizzle(expo, { schema });

/** Copy the database next to the original, replacing the previous copy. */
function backupDatabase(): void {
  try {
    const copy = openDatabaseSync(BACKUP_NAME);
    try {
      backupDatabaseSync({ sourceDatabase: expo, destDatabase: copy });
    } finally {
      copy.closeSync();
    }
  } catch (e) {
    // The copy is a second safety net. Migrations roll back on their own, so
    // a full disk should not stop the app from opening.
    Logger.warn('Database', 'Backup before migration failed:', e);
  }
}

/** Run pending migrations on startup. Throws `MigrationError` and keeps all data on failure. */
export function runMigrations(): void {
  expo.execSync('PRAGMA journal_mode = WAL;');
  // With WAL, only a power cut can lose the last saves, and it cannot damage the database.
  expo.execSync('PRAGMA synchronous = NORMAL;');
  expo.execSync('PRAGMA foreign_keys = ON;');
  applyMigrations(expo, migrationStatements, backupDatabase);
}
