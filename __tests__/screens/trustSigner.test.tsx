jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), __esModule: true, useReducedMotion: () => true }));
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@shopify/flash-list', () => ({ FlashList: require('react-native').FlatList }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock('@db/queries/repos', () => ({
  getAllRepos: jest.fn(async () => [{ id: 1, name: 'Keiyoushi', url: 'https://example.org/index.json', enabled: true }]),
}));
jest.mock('extension-bridge', () => ({
  ExtensionBridge: {
    getInstalledExtensions: jest.fn(async () => []),
    installExtension: jest.fn(),
    trustSigner: jest.fn(async () => {}),
  },
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ExtensionBridge } from 'extension-bridge';
import ExtensionsScreen from '../../app/extensions/index';

const PKG = 'eu.kanade.tachiyomi.extension.en.a';
const install = jest.mocked(ExtensionBridge.installExtension);
let client: QueryClient;

beforeEach(async () => {
  jest.clearAllMocks();
  const entry = {
    name: 'Reader', packageName: PKG, resources: { apkUrl: 'https://example.org/a.apk' },
    versionCode: 5, versionName: '1.6.5', sources: [{ id: '1', name: 'Reader', language: 'en' }],
  };
  global.fetch = jest.fn(async () => ({
    ok: true, status: 200, json: async () => ({ signingKey: 'aa11', extensionList: { extensions: [entry] } }),
  })) as unknown as typeof fetch;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  install.mockResolvedValueOnce({ untrustedSigner: 'aa11' });
  await render(<QueryClientProvider client={client}><ExtensionsScreen /></QueryClientProvider>);
  await fireEvent.press(await screen.findByLabelText('Install Reader'));
  await screen.findByText('Trust Keiyoushi?');
});
afterEach(() => client.clear());

it('asks before it trusts a new signer, then installs', async () => {
  expect(ExtensionBridge.trustSigner).not.toHaveBeenCalled();
  expect(screen.getByText('This is the key that the repository publishes.')).toBeTruthy();
  install.mockResolvedValueOnce({
    pkgName: PKG, name: 'Reader', versionName: '1.6.5', versionCode: 5, lang: 'en', isNsfw: false, sources: [], signer: 'aa11', trusted: true,
  });

  await fireEvent.press(screen.getByText('Trust and install'));

  await waitFor(() => expect(install).toHaveBeenCalledTimes(2));
  expect(ExtensionBridge.trustSigner).toHaveBeenCalledWith('aa11', 'Keiyoushi');
  expect(install).toHaveBeenLastCalledWith('https://example.org/a.apk', PKG, 5, 'aa11');
});

it('installs nothing when the answer is no', async () => {
  await fireEvent.press(screen.getByText('Cancel'));
  expect(ExtensionBridge.trustSigner).not.toHaveBeenCalled();
  expect(install).toHaveBeenCalledTimes(1);
});
