import 'react-native-gesture-handler/jestSetup';
jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), __esModule: true, useReducedMotion: () => true }));
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn(), push: jest.fn() }) }));

const mockFiles = new Map<string, string>();
jest.mock('expo-file-system', () => ({
  Paths: { document: 'documents' },
  File: class {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    create() {
      mockFiles.set(this.uri, '');
    }
    delete() {
      mockFiles.delete(this.uri);
    }
    write(content: string) {
      mockFiles.set(this.uri, content);
    }
    async text() {
      return mockFiles.get(this.uri)!;
    }
  },
}));

type Repo = { id: number; url: string; name: string; enabled: boolean };
let mockRepos: Repo[] = [];
jest.mock('@db/queries/repos', () => ({
  getAllRepos: jest.fn(async () => mockRepos),
  addRepo: jest.fn(async (url: string, name: string) => {
    const repo = { id: mockRepos.length + 1, url, name, enabled: true };
    mockRepos = [...mockRepos, repo];
    return repo;
  }),
  toggleRepo: jest.fn(async (id: number, enabled: boolean) => {
    mockRepos = mockRepos.map((repo) => (repo.id === id ? { ...repo, enabled } : repo));
  }),
}));

/** Follows the rules of the native installer. `signers` is who signed each download. */
const mockPhone = { installed: [] as { pkgName: string }[], trusted: new Set<string>(), signers: {} as Record<string, string> };
jest.mock('extension-bridge', () => {
  const bridge = {
    getInstalledExtensions: jest.fn(async () => mockPhone.installed),
    trustSigner: jest.fn(async (signer: string) => void mockPhone.trusted.add(signer)),
    installExtension: jest.fn(async (_url: string, pkgName: string, _code: number, published?: string, expected?: string) => {
      const signer = mockPhone.signers[pkgName];
      if (published !== undefined && published !== signer) throw new Error('Not from the people behind the repository.');
      if (!mockPhone.trusted.has(signer) || (expected !== undefined && expected !== signer)) return { untrustedSigner: signer };
      const ext = { pkgName, name: pkgName, sources: [{ id: `${pkgName}-1` }, { id: `${pkgName}-2` }], signer, trusted: true };
      mockPhone.installed = [...mockPhone.installed, ext];
      return ext;
    }),
  };
  return { __esModule: true, default: bridge, ExtensionBridge: bridge };
});

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import ExtensionBridge from 'extension-bridge';
import RestoreSourcesScreen from '../../app/settings/restore-sources';
import { rememberSources, useRestoreStore } from '@/library/sourcesFromFile';
import type { LibraryFile } from '@/transfer/format';
import { useSourceStore } from '@stores/sourceStore';
import { queryClient } from '@utils/queryClient';

const URL = 'https://example.org/repo/index.json';
const SAVED = 'documents/library-sources.json';
const ext = (pkgName: string, signer = 'aa') => ({ pkgName, name: `Name ${pkgName}`, versionName: '1', signer, sourcesOn: [`${pkgName}-1`, 'gone'] });
const file = (over: Partial<LibraryFile> = {}): LibraryFile => ({
  app: 'atahon', version: 1, device: 'Old phone', exportedAt: 1, manga: [], buckets: [],
  repos: [{ url: URL, name: 'Totally official', enabled: true }], extensions: [ext('a.one'), ext('a.two')], ...over,
});

/** What the repository offers, signed with `signingKey` according to itself. */
function publish(packages: string[], signingKey?: string) {
  const extensions = packages.map((packageName) => ({
    name: packageName, packageName, versionCode: 2, versionName: '2', resources: { apkUrl: `https://example.org/${packageName}.apk` }, sources: [],
  }));
  global.fetch = jest.fn(async () => ({
    ok: true, status: 200, json: async () => ({ name: 'Repo', signingKey, extensionList: { extensions } }),
  })) as unknown as typeof fetch;
}

const settle = () => act(() => new Promise((done) => setTimeout(done, 40)));
async function open(content: LibraryFile) {
  await rememberSources(content);
  await render(<RestoreSourcesScreen />);
  await settle();
}
async function tap(label: string | RegExp) {
  await fireEvent.press(screen.getAllByLabelText(label).pop()!);
  await settle();
}
const states = () => Object.fromEntries(Object.entries(useRestoreStore.getState().status).map(([key, s]) => [key, s.state]));

beforeEach(() => {
  jest.clearAllMocks();
  mockFiles.clear();
  mockRepos = [];
  Object.assign(mockPhone, { installed: [], trusted: new Set(), signers: { 'a.one': 'aa', 'a.two': 'aa' } });
  useSourceStore.setState({ enabledSourceIds: [] });
  queryClient.clear();
  queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
  publish(['a.one', 'a.two'], 'aa');
});
afterEach(() => queryClient.clear());

it('does nothing before the tap, and shows the address instead of the name in the file', async () => {
  await open(file());
  expect(screen.getByText(URL)).toBeTruthy();
  expect(screen.queryByText(/Totally official/)).toBeNull();
  expect(global.fetch).not.toHaveBeenCalled();
  expect(mockRepos).toEqual([]);
  expect(ExtensionBridge.installExtension).not.toHaveBeenCalled();
  expect(ExtensionBridge.trustSigner).not.toHaveBeenCalled();
});

it('adds, installs and turns on the same sources, then forgets the list', async () => {
  await open(file());
  await tap('Add and install');
  expect(states()).toEqual({ [URL]: 'done', 'a.one': 'done', 'a.two': 'done' });
  expect(mockRepos).toMatchObject([{ url: URL, name: 'Repo', enabled: true }]);
  expect(useSourceStore.getState().enabledSourceIds).toEqual(['a.one-1', 'a.two-1']);
  expect(mockFiles.has(SAVED)).toBe(false);
  expect(screen.getByText('Done')).toBeTruthy();
});

it('leaves out what was unticked, and keeps it for later', async () => {
  await open(file());
  await tap(/^Name a\.two/);
  await tap('Add and install');
  expect(mockPhone.installed.map((e) => e.pkgName)).toEqual(['a.one']);
  expect(mockFiles.has(SAVED)).toBe(true);
});

it('asks when the repository vouches for someone else than before, even if they are trusted', async () => {
  mockPhone.trusted.add('aa');
  await open(file({ extensions: [ext('a.one', 'bb'), ext('a.two')] }));
  await tap('Add and install');
  expect(states()).toMatchObject({ 'a.one': 'asking', 'a.two': 'done' });
  expect(mockPhone.installed.map((e) => e.pkgName)).toEqual(['a.two']);

  await tap('Review Name a.one');
  expect(screen.getByText('Someone else signed Name a.one')).toBeTruthy();
  await tap('Cancel');
  expect(mockPhone.installed).toHaveLength(1);

  await tap('Review Name a.one');
  await tap('Install');
  expect(states()).toMatchObject({ 'a.one': 'done' });
});

it('never trusts a signer because the file names them', async () => {
  publish(['a.one', 'a.two']);
  await open(file());
  await tap('Add and install');
  expect(states()).toEqual({ [URL]: 'done', 'a.one': 'asking', 'a.two': 'asking' });
  expect(ExtensionBridge.trustSigner).not.toHaveBeenCalled();
  await tap('Review Name a.one');
  expect(screen.getByText('Do you know where Name a.one comes from?')).toBeTruthy();
});

it('asks again when the download changes hands after the answer', async () => {
  publish(['a.one']);
  await open(file({ extensions: [ext('a.one')] }));
  await tap('Add and install');
  await tap('Review Name a.one');
  mockPhone.signers['a.one'] = 'evil';
  mockPhone.trusted.add('evil');
  await tap('Install');
  expect(states()).toMatchObject({ 'a.one': 'asking' });
  expect(mockPhone.installed).toEqual([]);
});

it('goes on when one fails, says why, and can try again', async () => {
  publish(['a.two'], 'aa');
  await open(file());
  await tap('Add and install');
  expect(states()).toMatchObject({ 'a.one': 'failed', 'a.two': 'done' });
  expect(screen.getByText('None of your repositories has it.')).toBeTruthy();
  expect(mockFiles.has(SAVED)).toBe(true);
  expect(screen.getByLabelText('Add and install')).toBeEnabled();
});

it('does not save a repository that does not answer', async () => {
  global.fetch = jest.fn(async () => ({ ok: false, status: 500 })) as unknown as typeof fetch;
  await open(file());
  await tap('Add and install');
  expect(mockRepos).toEqual([]);
  expect(states()).toEqual({ [URL]: 'failed', 'a.one': 'failed', 'a.two': 'failed' });
});

it('names a repository that could not be loaded', async () => {
  mockRepos = [{ id: 1, url: URL, name: 'Repo', enabled: true }];
  global.fetch = jest.fn(async () => ({ ok: false, status: 500 })) as unknown as typeof fetch;
  await open(file({ extensions: [ext('a.one')] }));
  await tap('Add and install');
  expect(screen.getByText('Could not load Repo. Try again.')).toBeTruthy();
});

it('adds a repository that was off as off, and still installs what came from it', async () => {
  await open(file({ repos: [{ url: URL, name: 'x', enabled: false }] }));
  await tap('Add and install');
  expect(mockRepos).toMatchObject([{ enabled: false }]);
  expect(states()).toMatchObject({ 'a.one': 'done' });
});

it('lists only what is not here, however the address is written', async () => {
  mockRepos = [{ id: 1, url: 'https://example.org/repo/index.min.json', name: 'Repo', enabled: true }];
  mockPhone.installed = [{ pkgName: 'a.one' }];
  await open(file());
  expect(screen.queryByText(URL)).toBeNull();
  expect(screen.queryByText('Name a.one')).toBeNull();
  expect(screen.getByText('Name a.two')).toBeTruthy();
});
