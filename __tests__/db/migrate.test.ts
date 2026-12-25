import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, MigrationError, type MigrationDatabase } from '../../src/db/migrate';
import { migrationStatements } from '../../src/db/migrations/migrations';

/** Real SQLite behind the small expo-sqlite interface that migrations use. */
function openDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  const db: MigrationDatabase = {
    execSync: (source) => sqlite.exec(source),
    getAllSync: <T>(source: string) => sqlite.prepare(source).all() as T[],
    runSync: (source, params) => sqlite.prepare(source).run(...params),
    withTransactionSync: (task) => {
      sqlite.exec('BEGIN');
      try {
        task();
        sqlite.exec('COMMIT');
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      }
    },
  };
  const count = (table: string) =>
    db.getAllSync<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)[0].n;
  const applied = () =>
    db.getAllSync<{ hash: string }>('SELECT hash FROM __drizzle_migrations ORDER BY id').map((r) => r.hash);
  const columns = (table: string) =>
    db.getAllSync<{ name: string }>(`PRAGMA table_info(${table})`).map((c) => c.name);
  return { db, count, applied, columns };
}

const ALL_TAGS = Object.keys(migrationStatements).sort();
const ADD_MANGA =
  "INSERT INTO manga (source_id, source_url, title, created_at, updated_at) VALUES ('1', '/a', 'A', 0, 0);";

describe('applyMigrations', () => {
  it('creates the full schema on a new install without a backup', () => {
    const { db, applied, columns } = openDatabase();
    const backup = jest.fn();
    applyMigrations(db, migrationStatements, backup);
    expect(applied()).toEqual(ALL_TAGS);
    expect(columns('manga')).toEqual(expect.arrayContaining(['smart_downloads', 'last_read_page']));
    expect(backup).not.toHaveBeenCalled();
  });

  it('does nothing when everything is applied', () => {
    const { db, count } = openDatabase();
    const backup = jest.fn();
    applyMigrations(db, migrationStatements, backup);
    db.execSync(ADD_MANGA);
    applyMigrations(db, migrationStatements, backup);
    expect(count('manga')).toBe(1);
    expect(backup).not.toHaveBeenCalled();
  });

  it('keeps the library and undoes the whole migration when one fails', () => {
    const { db, count, applied, columns } = openDatabase();
    applyMigrations(db, migrationStatements, jest.fn());
    db.execSync(ADD_MANGA);
    const backup = jest.fn(() => expect(count('manga')).toBe(1));

    const broken = {
      ...migrationStatements,
      '9000_broken': 'ALTER TABLE manga ADD COLUMN extra TEXT; DELETE FROM manga; SELECT * FROM missing;',
      '9001_later': 'CREATE TABLE later (id INTEGER);',
    };
    expect(() => applyMigrations(db, broken, backup)).toThrow(MigrationError);

    expect(count('manga')).toBe(1);
    expect(columns('manga')).not.toContain('extra');
    expect(applied()).toEqual(ALL_TAGS);
    expect(columns('later')).toEqual([]);
    expect(backup).toHaveBeenCalledTimes(1);
  });

  it('continues where it stopped once the migration is fixed', () => {
    const { db, count, applied } = openDatabase();
    applyMigrations(db, migrationStatements, jest.fn());
    db.execSync(ADD_MANGA);
    expect(() =>
      applyMigrations(db, { ...migrationStatements, '9000_next': 'nonsense;' }, jest.fn()),
    ).toThrow('Migration 9000_next failed');

    applyMigrations(db, { ...migrationStatements, '9000_next': 'CREATE TABLE next (id INTEGER);' }, jest.fn());
    expect(applied()).toEqual([...ALL_TAGS, '9000_next']);
    expect(count('manga')).toBe(1);
  });

  it('accepts columns that were added but never recorded', () => {
    const { db, count, applied, columns } = openDatabase();
    applyMigrations(db, migrationStatements, jest.fn());
    db.execSync(ADD_MANGA);
    // The app was killed after half of 0003, before it was recorded.
    db.execSync("DELETE FROM __drizzle_migrations WHERE hash = '0003_last_read_tracking'");
    db.execSync('ALTER TABLE manga DROP COLUMN last_read_page');

    applyMigrations(db, migrationStatements, jest.fn());
    expect(applied().sort()).toEqual(ALL_TAGS);
    expect(columns('manga')).toContain('last_read_page');
    expect(count('manga')).toBe(1);
  });
});
