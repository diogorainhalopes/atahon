import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

// ─── Manga ────────────────────────────────────────────────────────────────────

export const manga = sqliteTable(
  'manga',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    sourceId: text('source_id').notNull(),
    sourceUrl: text('source_url').notNull(),
    title: text('title').notNull(),
    author: text('author'),
    artist: text('artist'),
    description: text('description'),
    status: integer('status').notNull().default(0), // 0=unknown,1=ongoing,2=completed,3=licensed,4=hiatus,5=cancelled
    thumbnailUrl: text('thumbnail_url'),
    genre: text('genre'), // JSON array string
    memo: text('memo'), // JSON object owned by the source, passed back to it
    inLibrary: integer('in_library', { mode: 'boolean' }).notNull().default(false),
    libraryAddedAt: integer('library_added_at'), // unix timestamp
    lastUpdatedAt: integer('last_updated_at'), // when the source was last asked for chapters
    failingSince: integer('failing_since'), // first of the checks that failed in a row, null when the last one worked
    failedAt: integer('failed_at'), // the last one that failed
    initialized: integer('initialized', { mode: 'boolean' }).notNull().default(false),
    smartDownloads: integer('smart_downloads', { mode: 'boolean' }).notNull().default(false),
    lastReadChapterId: integer('last_read_chapter_id'), // chapter.id
    lastReadPage: integer('last_read_page').notNull().default(0), // page number in that chapter
    createdAt: integer('created_at').notNull().$defaultFn(() => Math.floor(Date.now() / 1000)),
    updatedAt: integer('updated_at').notNull().$defaultFn(() => Math.floor(Date.now() / 1000)),
  },
  (t) => ({
    bySource: index('manga_source').on(t.sourceId, t.sourceUrl),
  }),
);

// ─── Chapter ──────────────────────────────────────────────────────────────────

export const chapter = sqliteTable(
  'chapter',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    mangaId: integer('manga_id')
      .notNull()
      .references(() => manga.id, { onDelete: 'cascade' }),
    sourceUrl: text('source_url').notNull(),
    name: text('name').notNull(),
    chapterNumber: real('chapter_number'),
    volumeNumber: real('volume_number'),
    sourceOrder: integer('source_order').notNull().default(0), // place in the source's list, oldest first
    scanlator: text('scanlator'),
    uploadDate: integer('upload_date'), // unix timestamp
    memo: text('memo'), // JSON object owned by the source, passed back to it
    read: integer('read', { mode: 'boolean' }).notNull().default(false),
    readAt: integer('read_at'), // when it was last finished or marked as read
    lastPageRead: integer('last_page_read').notNull().default(0),
    bookmark: integer('bookmark', { mode: 'boolean' }).notNull().default(false),
    downloadStatus: integer('download_status').notNull().default(0), // 0=none,1=queued,2=downloading,3=done,4=error
    downloadedAt: integer('downloaded_at'),
    createdAt: integer('created_at').notNull().$defaultFn(() => Math.floor(Date.now() / 1000)),
  },
  (t) => ({
    uniqueChapter: uniqueIndex('unique_chapter').on(t.mangaId, t.sourceUrl),
    byUpload: index('chapter_upload').on(t.uploadDate, t.chapterNumber),
    byRead: index('chapter_read').on(t.mangaId, t.read),
  }),
);

// ─── History ──────────────────────────────────────────────────────────────────

export const history = sqliteTable(
  'history',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    chapterId: integer('chapter_id')
      .notNull()
      .references(() => chapter.id, { onDelete: 'cascade' }),
    mangaId: integer('manga_id')
      .notNull()
      .references(() => manga.id, { onDelete: 'cascade' }),
    readAt: integer('read_at').notNull().$defaultFn(() => Math.floor(Date.now() / 1000)),
    readDuration: integer('read_duration').notNull().default(0), // seconds
  },
  (t) => ({
    byChapter: index('history_chapter').on(t.chapterId),
    byReadAt: index('history_read_at').on(t.readAt),
  }),
);

// ─── Category ─────────────────────────────────────────────────────────────────

export const category = sqliteTable('category', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  order: integer('order').notNull().default(0),
  flags: integer('flags').notNull().default(0),
  createdAt: integer('created_at').notNull().$defaultFn(() => Math.floor(Date.now() / 1000)),
});

// ─── Manga ↔ Category ─────────────────────────────────────────────────────────

export const mangaCategory = sqliteTable(
  'manga_category',
  {
    mangaId: integer('manga_id')
      .notNull()
      .references(() => manga.id, { onDelete: 'cascade' }),
    categoryId: integer('category_id')
      .notNull()
      .references(() => category.id, { onDelete: 'cascade' }),
  },
  (t) => ({
    pk: uniqueIndex('manga_category_pk').on(t.mangaId, t.categoryId),
  }),
);

// ─── Download Queue ───────────────────────────────────────────────────────────

export const downloadQueue = sqliteTable('download_queue', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  chapterId: integer('chapter_id')
    .notNull()
    .references(() => chapter.id, { onDelete: 'cascade' }),
  mangaId: integer('manga_id')
    .notNull()
    .references(() => manga.id, { onDelete: 'cascade' }),
  priority: integer('priority').notNull().default(0),
  status: integer('status').notNull().default(0), // 0=queued,1=downloading,2=paused,3=error
  progress: real('progress').notNull().default(0), // 0.0–1.0
  error: text('error'),
  addedAt: integer('added_at').notNull().$defaultFn(() => Math.floor(Date.now() / 1000)),
});

// ─── Extension Repo ───────────────────────────────────────────────────────────

export const extensionRepo = sqliteTable('extension_repo', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  url: text('url').notNull().unique(),
  name: text('name').notNull(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  lastFetchedAt: integer('last_fetched_at'),
  createdAt: integer('created_at').notNull().$defaultFn(() => Math.floor(Date.now() / 1000)),
});

// ─── Types ────────────────────────────────────────────────────────────────────

export type Manga = typeof manga.$inferSelect;
export type NewManga = typeof manga.$inferInsert;
export type Chapter = typeof chapter.$inferSelect;
export type NewChapter = typeof chapter.$inferInsert;
export type History = typeof history.$inferSelect;
export type Category = typeof category.$inferSelect;
export type DownloadQueue = typeof downloadQueue.$inferSelect;
export type ExtensionRepo = typeof extensionRepo.$inferSelect;
