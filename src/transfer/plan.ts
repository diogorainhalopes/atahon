import { mangaKey, type FileBucket, type FileChapter, type FileManga, type LibraryFile } from './format';

/**
 * `add` never takes anything away. `replace` makes the library match the file. `undo` is a replace
 * with the copy that was saved here, so it also brings back which manga had smart downloads.
 */
export type ImportMode = 'add' | 'replace' | 'undo';

export interface LocalChapter extends FileChapter {
  id: number;
  downloaded: boolean;
}

export interface LocalManga extends Omit<FileManga, 'chapters'> {
  id: number;
  chapters: LocalChapter[];
}

export interface LocalLibrary {
  manga: LocalManga[];
  buckets: FileBucket[];
}

export type Progress = Pick<FileChapter, 'read' | 'readAt' | 'page' | 'bookmark' | 'openedAt'>;
export type Place = Pick<FileManga, 'inLibrary' | 'addedAt' | 'smartDownloads' | 'lastChapter' | 'lastPage' | 'buckets'>;

export interface MangaChange {
  id: number;
  /** Set when any of it changes. */
  place?: Place;
  addChapters: FileChapter[];
  progress: ({ id: number } & Progress)[];
}

export interface ImportSummary {
  mangaAdded: number;
  mangaRemoved: number;
  chaptersRead: number;
  chaptersUnread: number;
  /** Chapters where only the page, bookmark or date is different. */
  chaptersMoved: number;
  bucketsAdded: number;
  bucketsRemoved: number;
  downloadsDeleted: number;
  /** False when the file has nothing that is not here already. */
  changes: boolean;
}

export interface ImportPlan {
  addBuckets: FileBucket[];
  removeBuckets: string[];
  addManga: FileManga[];
  changeManga: MangaChange[];
  removeManga: number[];
  summary: ImportSummary;
}

const NOTHING: Progress = { read: false, readAt: null, page: 0, bookmark: false, openedAt: null };

const later = (a: number | null, b: number | null) => (a === null || b === null ? (a ?? b) : Math.max(a, b));

export const hasProgress = (c: Progress) => c.read || c.bookmark || c.page > 0 || c.openedAt !== null;

/** What is worth taking along. The rest was only looked at while browsing. */
export const isKept = (m: { inLibrary: boolean; chapters: Progress[] }) => m.inLibrary || m.chapters.some(hasProgress);

const lastOpened = (chapters: Progress[]) => chapters.reduce<number>((at, c) => Math.max(at, c.openedAt ?? 0), 0);

function mergeProgress(here: Progress, there: Progress): Progress {
  return {
    read: here.read || there.read,
    readAt: later(here.readAt, there.readAt),
    page: Math.max(here.page, there.page),
    bookmark: here.bookmark || there.bookmark,
    openedAt: later(here.openedAt, there.openedAt),
  };
}

const sameProgress = (a: Progress, b: Progress) =>
  a.read === b.read && a.readAt === b.readAt && a.page === b.page && a.bookmark === b.bookmark && a.openedAt === b.openedAt;

const samePlace = (a: Place, b: Place) =>
  a.inLibrary === b.inLibrary &&
  a.addedAt === b.addedAt &&
  a.smartDownloads === b.smartDownloads &&
  a.lastChapter === b.lastChapter &&
  a.lastPage === b.lastPage &&
  a.buckets.length === b.buckets.length &&
  a.buckets.every((name) => b.buckets.includes(name));

function mergePlace(here: LocalManga, there: FileManga): Place {
  // Continue goes where this manga was read last.
  const from = here.lastChapter === null || lastOpened(there.chapters) > lastOpened(here.chapters) ? there : here;
  const { lastChapter, lastPage } = from.lastChapter === null ? here : from;
  return {
    inLibrary: here.inLibrary || there.inLibrary,
    addedAt: here.inLibrary ? here.addedAt : there.addedAt,
    smartDownloads: here.smartDownloads,
    lastChapter,
    lastPage,
    buckets: [...new Set([...here.buckets, ...there.buckets])],
  };
}

/** Works out what an import would do, without doing any of it. */
export function planImport(local: LocalLibrary, file: LibraryFile, mode: ImportMode): ImportPlan {
  const adding = mode === 'add';
  const here = new Map<string, LocalManga>();
  for (const manga of local.manga) {
    const known = here.get(mangaKey(manga));
    if (!known || (!known.inLibrary && manga.inLibrary)) here.set(mangaKey(manga), manga);
  }
  const summary: ImportSummary = {
    mangaAdded: 0,
    mangaRemoved: 0,
    chaptersRead: 0,
    chaptersUnread: 0,
    chaptersMoved: 0,
    bucketsAdded: 0,
    bucketsRemoved: 0,
    downloadsDeleted: 0,
    changes: false,
  };
  const count = (before: Progress, after: Progress) => {
    if (after.read !== before.read) summary[after.read ? 'chaptersRead' : 'chaptersUnread']++;
    else if (!sameProgress(before, after)) summary.chaptersMoved++;
  };

  const addManga: FileManga[] = [];
  const changeManga: MangaChange[] = [];
  const met = new Set<number>();
  for (const there of file.manga) {
    const manga = here.get(mangaKey(there));
    if (!manga) {
      // New manga must not start downloading by themselves.
      addManga.push({ ...there, smartDownloads: mode === 'undo' && there.smartDownloads });
      if (there.inLibrary) summary.mangaAdded++;
      for (const chapter of there.chapters) count(NOTHING, chapter);
      continue;
    }
    met.add(manga.id);

    const place: Place = adding
      ? mergePlace(manga, there)
      : { ...there, smartDownloads: mode === 'undo' ? there.smartDownloads : manga.smartDownloads };
    const change: MangaChange = { id: manga.id, addChapters: [], progress: [] };
    if (!samePlace(manga, place)) change.place = place;
    if (place.inLibrary && !manga.inLibrary) summary.mangaAdded++;
    if (!place.inLibrary && manga.inLibrary) summary.mangaRemoved++;

    const theirs = new Map(there.chapters.map((c) => [c.url, c]));
    for (const chapter of manga.chapters) {
      const other = theirs.get(chapter.url);
      theirs.delete(chapter.url);
      const after = adding ? mergeProgress(chapter, other ?? NOTHING) : (other ?? NOTHING);
      if (sameProgress(chapter, after)) continue;
      const { read, readAt, page, bookmark, openedAt } = after;
      change.progress.push({ id: chapter.id, read, readAt, page, bookmark, openedAt });
      count(chapter, after);
    }
    for (const chapter of theirs.values()) {
      change.addChapters.push(chapter);
      count(NOTHING, chapter);
    }
    if (change.place || change.addChapters.length > 0 || change.progress.length > 0) changeManga.push(change);
  }

  const removed = adding ? [] : local.manga.filter((m) => !met.has(m.id) && isKept(m));
  for (const manga of removed) {
    if (manga.inLibrary) summary.mangaRemoved++;
    summary.downloadsDeleted += manga.chapters.filter((c) => c.downloaded).length;
  }

  const bucketsHere = new Set(local.buckets.map((b) => b.name));
  const bucketsThere = new Set(file.buckets.map((b) => b.name));
  const addBuckets = file.buckets.filter((b) => !bucketsHere.has(b.name));
  const removeBuckets = adding ? [] : [...bucketsHere].filter((name) => !bucketsThere.has(name));
  summary.bucketsAdded = addBuckets.length;
  summary.bucketsRemoved = removeBuckets.length;
  summary.changes =
    addManga.length + changeManga.length + removed.length + addBuckets.length + removeBuckets.length > 0;

  return { addBuckets, removeBuckets, addManga, changeManga, removeManga: removed.map((m) => m.id), summary };
}
