import { decodeLibrary, type LibraryFile } from '../../src/transfer/format';

const chapter = {
  url: '/c1', name: 'Chapter "1" 🍙', number: 1, volume: null, order: 1, scanlator: null, uploadDate: 5, memo: null,
  read: true, readAt: 10, page: 3, bookmark: false, openedAt: 10,
};
const manga = {
  sourceId: '9007199254740993', url: '/a', title: 'A', author: null, artist: null, description: null, status: 1, thumbnailUrl: null,
  genre: null, memo: null, initialized: true, inLibrary: true, addedAt: 1, smartDownloads: false, lastChapter: '/c1', lastPage: 3,
  buckets: ['Best'], chapters: [chapter],
};
const file: LibraryFile = {
  app: 'atahon', version: 1, device: 'Phone', exportedAt: 100, manga: [manga], buckets: [{ name: 'Best', order: 0, createdAt: 1 }],
  repos: [{ url: 'https://example.org/index.json', name: 'Example', enabled: true }],
  extensions: [{ pkgName: 'org.example', name: 'Example', versionName: '1', signer: 'ab', sourcesOn: ['1'] }],
};
const decode = (value: unknown) => decodeLibrary(JSON.stringify(value));

it('reads what was written', () => expect(decode(file)).toEqual(file));

it('refuses a file that was cut off', () => {
  const content = JSON.stringify(file);
  expect(() => decodeLibrary(content.slice(0, content.length / 2))).toThrow('damaged');
  expect(() => decodeLibrary('')).toThrow('damaged');
});

it('refuses files from other apps', () => {
  for (const other of [null, 4, [], {}, { version: 1, manga: [] }]) expect(() => decode(other)).toThrow('not made by Atahon');
});

it('asks for an update when the file is from a newer version', () =>
  expect(() => decode({ ...file, version: 2 })).toThrow('newer version'));

it('refuses values of the wrong kind', () => {
  expect(() => decode({ ...file, manga: undefined })).toThrow('damaged');
  expect(() => decode({ ...file, manga: [{ ...manga, sourceId: 5 }] })).toThrow('damaged');
  expect(() => decode({ ...file, manga: [{ ...manga, chapters: [{ ...chapter, page: -1 }] }] })).toThrow('damaged');
});

it('leaves out repeated manga and chapters, and fields it does not know', () => {
  const twice = { ...manga, extra: 1, chapters: [chapter, { ...chapter, name: 'again' }] };
  expect(decode({ ...file, manga: [twice, manga] })).toEqual(file);
});
