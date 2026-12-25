/** The part of expo-sqlite's SQLiteDatabase that migrations need. */
export interface MigrationDatabase {
  execSync(source: string): void;
  getAllSync<T>(source: string): T[];
  runSync(source: string, params: (string | number)[]): unknown;
  withTransactionSync(task: () => void): void;
}

export class MigrationError extends Error {
  constructor(
    readonly tag: string,
    readonly original: unknown,
  ) {
    super(
      `Migration ${tag} failed: ${original instanceof Error ? original.message : String(original)}`,
    );
    this.name = 'MigrationError';
  }
}

const ADD_COLUMN = /ALTER TABLE\s+`?(\w+)`?\s+ADD COLUMN\s+`?(\w+)`?[^;]*;/gi;

/**
 * SQLite has no `ADD COLUMN IF NOT EXISTS`. Older versions of the app could add
 * a column and be killed before recording the migration, so skip columns that
 * are already there instead of failing on them forever.
 */
function skipExistingColumns(db: MigrationDatabase, sql: string): string {
  return sql.replace(ADD_COLUMN, (statement, table: string, column: string) => {
    const columns = db.getAllSync<{ name: string }>(`PRAGMA table_info(\`${table}\`)`);
    return columns.some((c) => c.name === column) ? '' : statement;
  });
}

/**
 * Apply pending migrations in tag order. Each one runs in its own transaction
 * together with its bookkeeping row, so it is either fully applied or not at
 * all. Never deletes data: on failure it throws and leaves the database as it
 * was after the last successful migration.
 *
 * `backup` runs once, before the first pending migration of an existing database.
 */
export function applyMigrations(
  db: MigrationDatabase,
  statements: Record<string, string>,
  backup: () => void,
): void {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS __drizzle_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hash TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL
    );
  `);

  const applied = new Set(
    db.getAllSync<{ hash: string }>('SELECT hash FROM __drizzle_migrations').map((r) => r.hash),
  );
  const pending = Object.keys(statements)
    .filter((tag) => !applied.has(tag))
    .sort((a, b) => a.localeCompare(b));

  if (pending.length > 0 && applied.size > 0) backup();

  for (const tag of pending) {
    try {
      db.withTransactionSync(() => {
        db.execSync(skipExistingColumns(db, statements[tag]));
        db.runSync('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)', [
          tag,
          Date.now(),
        ]);
      });
    } catch (e) {
      throw new MigrationError(tag, e);
    }
  }
}
