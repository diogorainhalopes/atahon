import 'react-native-gesture-handler/jestSetup';
jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), __esModule: true, useReducedMotion: () => true }));
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn(), push: mockPush }) }));
jest.mock('@db/queries/repos', () => ({ getAllRepos: jest.fn(async () => []) }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { deviceName: 'Here' } }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => {}) }));
jest.mock('extension-bridge', () => ({ __esModule: true, default: { getInstalledExtensions: jest.fn(async () => []), saveFile: jest.fn(async () => true) } }));
jest.mock('@queries/downloads', () => ({ deleteMangaDownloads: jest.fn(async () => {}) }));
jest.mock('@db/queries/transfer', () => ({ readLibrary: jest.fn(), readRepos: () => [], importLibrary: jest.fn() }));

/** Files by address. A disk that is full refuses to write. */
const mockDisk = { files: new Map<string, string>(), full: false, picked: '' as string | Error };
jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    modificationTime = 1_000_000;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
    get name() {
      return this.uri.split('/').pop();
    }
    get exists() {
      return mockDisk.files.has(this.uri);
    }
    create() {
      mockDisk.files.set(this.uri, '');
    }
    delete() {
      mockDisk.files.delete(this.uri);
    }
    write(content: string) {
      if (mockDisk.full) throw new Error('No space left');
      mockDisk.files.set(this.uri, content);
    }
    move(to: File) {
      if (to.exists) throw new Error('Already there');
      mockDisk.files.set(to.uri, mockDisk.files.get(this.uri)!);
      mockDisk.files.delete(this.uri);
    }
    async text() {
      return mockDisk.files.get(this.uri)!;
    }
    static async pickFileAsync() {
      if (mockDisk.picked instanceof Error) throw mockDisk.picked;
      mockDisk.files.set('picked', mockDisk.picked);
      return new File('picked');
    }
  }
  return { File, Paths: { document: 'documents', cache: 'cache' } };
});

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { shareAsync } from 'expo-sharing';
import ExtensionBridge from 'extension-bridge';
import LibraryFileScreen from '../../app/settings/library-file';
import { importLibrary, readLibrary } from '@db/queries/transfer';
import { deleteMangaDownloads } from '@queries/downloads';

const COPY = 'documents/library-before-replace.json';
const chapter = {
  url: '/1', name: '1', number: 1, volume: null, order: 1, scanlator: null, uploadDate: null, memo: null,
  read: true, readAt: 5, page: 0, bookmark: false, openedAt: 5,
};
const manga = (url: string) => ({
  sourceId: 's', url, title: url, author: null, artist: null, description: null, status: 0, thumbnailUrl: null, genre: null, memo: null,
  initialized: true, inLibrary: true, addedAt: 1, smartDownloads: false, lastChapter: null, lastPage: 0, buckets: [], chapters: [chapter],
});
const file = { app: 'atahon', version: 1, device: 'Old phone', exportedAt: 100, manga: [manga('/new')], buckets: [], repos: [], extensions: [] };

const press = async (label: string) => {
  // The last one: the title of a section can be the same as a button.
  await fireEvent.press((await screen.findAllByText(label)).pop()!);
  await act(() => new Promise((done) => setTimeout(done, 80)));
};

beforeEach(async () => {
  jest.clearAllMocks();
  mockDisk.files.clear();
  mockDisk.full = false;
  mockDisk.picked = JSON.stringify(file);
  const here = { ...manga('/here'), id: 1, chapters: [{ ...chapter, id: 1, downloaded: true }] };
  jest.mocked(readLibrary).mockReturnValue({ manga: [here], buckets: [] });
  jest.mocked(importLibrary).mockReturnValue({ removeManga: [1], summary: {} } as never);
  await render(<LibraryFileScreen />);
});

it('exports the library without ids and offers to send it', async () => {
  await press('Send to another device');
  const uri = jest.mocked(shareAsync).mock.calls[0][0];
  expect(uri).toMatch(/^cache\/atahon-library-\d{4}-\d\d-\d\d\.json$/);
  expect(JSON.parse(mockDisk.files.get(uri)!)).toMatchObject({ app: 'atahon', device: 'Here', manga: [manga('/here')] });
});

it('saves the library where the user chooses', async () => {
  const saveFile = jest.mocked(ExtensionBridge.saveFile);
  await press('Save on this device');
  const [uri, name, type] = saveFile.mock.calls[0];
  expect(JSON.parse(mockDisk.files.get(uri)!).manga).toEqual([manga('/here')]);
  expect(name).toMatch(/^atahon-library-.*\.json$/);
  expect(type).toBe('application/json');
  expect(shareAsync).not.toHaveBeenCalled();

  saveFile.mockRejectedValueOnce(new Error('ENOSPC'));
  await press('Save on this device');
  expect(screen.getByText(/could not be saved there/)).toBeTruthy();
});

it('shows what would change, and adds without a copy', async () => {
  await press('Choose a file');
  expect(screen.getByText('1 manga added')).toBeTruthy();
  expect(screen.queryByText('1 manga removed')).toBeNull();
  expect(importLibrary).not.toHaveBeenCalled();
  await press('Import');
  expect(importLibrary).toHaveBeenCalledWith(file, 'add');
  expect(mockDisk.files.has(COPY)).toBe(false);
});

it('offers repositories and extensions after the import, also when the library is here already', async () => {
  const repos = [{ url: 'https://example.org/index.json', name: 'Repo', enabled: true }];
  mockDisk.picked = JSON.stringify({ ...file, repos });
  await press('Choose a file');
  expect(screen.getByText(/get back 1 repository from there/)).toBeTruthy();
  await press('Import');
  expect(mockPush).toHaveBeenCalledWith('/settings/restore-sources');

  mockPush.mockClear();
  jest.mocked(importLibrary).mockClear();
  mockDisk.picked = JSON.stringify({ ...file, manga: [], repos });
  await press('Choose a file');
  await press('Continue');
  expect(importLibrary).not.toHaveBeenCalled();
  expect(mockPush).toHaveBeenCalledWith('/settings/restore-sources');
  expect(screen.getByText('Get your sources back')).toBeTruthy();
});

const replace = async () => {
  await press('Choose a file');
  await fireEvent.press(screen.getByLabelText('Replace'));
  expect(screen.getByText('1 downloaded chapter deleted')).toBeTruthy();
  await press('Import');
  expect(importLibrary).not.toHaveBeenCalled();
  await fireEvent.press(screen.getAllByLabelText('Replace').pop()!);
  await act(() => new Promise((done) => setTimeout(done, 80)));
};

it('asks before replacing, keeps a copy, and can go back to it', async () => {
  await replace();
  expect(importLibrary).toHaveBeenCalledWith(file, 'replace');
  expect(deleteMangaDownloads).toHaveBeenCalledWith(1);
  expect(JSON.parse(mockDisk.files.get(COPY)!).manga).toEqual([manga('/here')]);

  await press('Undo last replace');
  await press('Undo');
  expect(importLibrary).toHaveBeenLastCalledWith(expect.objectContaining({ manga: [manga('/here')] }), 'undo');
});

it('does not replace anything when the copy cannot be saved', async () => {
  mockDisk.full = true;
  await replace();
  expect(importLibrary).not.toHaveBeenCalled();
  expect(screen.getByText(/could not save a copy/)).toBeTruthy();
});

it('keeps the older copy when replacing fails', async () => {
  mockDisk.files.set(COPY, 'older');
  jest.mocked(importLibrary).mockImplementation(() => {
    throw new Error('Disk error');
  });
  await replace();
  expect(mockDisk.files.get(COPY)).toBe('older');
  expect(screen.getByText(/did not work, so nothing was changed/)).toBeTruthy();
});

it('says what is wrong with a file, and nothing when none was chosen', async () => {
  mockDisk.picked = '{"app":';
  await press('Choose a file');
  expect(screen.getByText(/damaged/)).toBeTruthy();
  mockDisk.picked = Object.assign(new Error('The file picker was cancelled'), { code: 'ERR_PICKER_CANCELLED' });
  await press('Choose a file');
  expect(screen.queryByText(/damaged|cancelled/)).toBeNull();
});
