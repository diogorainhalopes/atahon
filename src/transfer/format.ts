/**
 * The file that carries a library to another device. It has no database ids: a manga is its source
 * and address, a chapter its address within the manga, and a bucket its name.
 */
export const FILE_VERSION = 1;

export interface FileChapter {
  url: string;
  name: string;
  number: number | null;
  volume: number | null;
  order: number;
  scanlator: string | null;
  uploadDate: number | null;
  memo: string | null;
  read: boolean;
  readAt: number | null;
  page: number;
  bookmark: boolean;
  /** Its place in the history. A chapter has at most one. */
  openedAt: number | null;
}

export interface FileManga {
  sourceId: string;
  url: string;
  title: string;
  author: string | null;
  artist: string | null;
  description: string | null;
  status: number;
  thumbnailUrl: string | null;
  genre: string | null;
  memo: string | null;
  initialized: boolean;
  inLibrary: boolean;
  addedAt: number | null;
  smartDownloads: boolean;
  /** Address of the chapter where Continue goes. */
  lastChapter: string | null;
  lastPage: number;
  buckets: string[];
  chapters: FileChapter[];
}

export interface FileBucket {
  name: string;
  order: number;
  createdAt: number;
}

export interface FileRepo {
  url: string;
  name: string;
  enabled: boolean;
}

export interface FileExtension {
  pkgName: string;
  name: string;
  versionName: string;
  /** Who signed it. Only ever used to ask more questions, never to trust someone. */
  signer: string;
  /** Ids of its sources that are turned on. */
  sourcesOn: string[];
}

export interface LibraryFile {
  app: 'atahon';
  version: number;
  device: string;
  exportedAt: number;
  manga: FileManga[];
  buckets: FileBucket[];
  repos: FileRepo[];
  extensions: FileExtension[];
}

export const mangaKey = ({ sourceId, url }: Pick<FileManga, 'sourceId' | 'url'>) => `${sourceId}\n${url}`;

// ─── Reading ──────────────────────────────────────────────────────────────────

type Check<T> = (value: unknown) => T;

class WrongShape extends Error {}

const text: Check<string> = (v) => {
  if (typeof v !== 'string') throw new WrongShape();
  return v;
};
const flag: Check<boolean> = (v) => {
  if (typeof v !== 'boolean') throw new WrongShape();
  return v;
};
const real: Check<number> = (v) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new WrongShape();
  return v;
};
const whole: Check<number> = (v) => {
  if (!Number.isSafeInteger(v) || (v as number) < 0) throw new WrongShape();
  return v as number;
};
const maybe =
  <T>(check: Check<T>): Check<T | null> =>
  (v) =>
    v === null ? null : check(v);
/** Every item, without the ones that repeat an earlier key. */
const list =
  <T>(check: Check<T>, key: (item: T) => string): Check<T[]> =>
  (v) => {
    if (!Array.isArray(v)) throw new WrongShape();
    const items = new Map<string, T>();
    for (const entry of v) {
      const item = check(entry);
      if (!items.has(key(item))) items.set(key(item), item);
    }
    return [...items.values()];
  };
/** Keeps only the fields that are named here. */
const shape =
  <T>(fields: { [K in keyof T]: Check<T[K]> }): Check<T> =>
  (v) => {
    if (typeof v !== 'object' || v === null) throw new WrongShape();
    const result = {} as T;
    for (const name in fields) result[name] = fields[name]((v as Record<string, unknown>)[name]);
    return result;
  };

const same = (value: string) => value;

const readChapter = shape<FileChapter>({
  url: text,
  name: text,
  number: maybe(real),
  volume: maybe(real),
  order: whole,
  scanlator: maybe(text),
  uploadDate: maybe(real),
  memo: maybe(text),
  read: flag,
  readAt: maybe(whole),
  page: whole,
  bookmark: flag,
  openedAt: maybe(whole),
});

const readManga = shape<FileManga>({
  sourceId: text,
  url: text,
  title: text,
  author: maybe(text),
  artist: maybe(text),
  description: maybe(text),
  status: whole,
  thumbnailUrl: maybe(text),
  genre: maybe(text),
  memo: maybe(text),
  initialized: flag,
  inLibrary: flag,
  addedAt: maybe(whole),
  smartDownloads: flag,
  lastChapter: maybe(text),
  lastPage: whole,
  buckets: list(text, same),
  chapters: list(readChapter, (c) => c.url),
});

const readFile = shape<Omit<LibraryFile, 'app' | 'version'>>({
  device: text,
  exportedAt: whole,
  manga: list(readManga, mangaKey),
  buckets: list(shape<FileBucket>({ name: text, order: real, createdAt: whole }), (b) => b.name),
  repos: list(shape<FileRepo>({ url: text, name: text, enabled: flag }), (r) => r.url),
  extensions: list(
    shape<FileExtension>({ pkgName: text, name: text, versionName: text, signer: text, sourcesOn: list(text, same) }),
    (e) => e.pkgName,
  ),
});

/** Throws an `Error` with a message meant for the user if this is not a complete library file. */
export function decodeLibrary(content: string): LibraryFile {
  let data: { app?: unknown; version?: unknown } | null;
  try {
    data = JSON.parse(content);
  } catch {
    throw new Error('This file is damaged, or it was not made by Atahon.');
  }
  if (data?.app !== 'atahon' || typeof data.version !== 'number') throw new Error('This file was not made by Atahon.');
  if (data.version > FILE_VERSION) {
    throw new Error('This file was made by a newer version of Atahon. Update Atahon on this device first.');
  }
  try {
    return { app: 'atahon', version: data.version, ...readFile(data) };
  } catch (e) {
    if (e instanceof WrongShape) throw new Error('This file is damaged. Export it again on the other device.');
    throw e;
  }
}
