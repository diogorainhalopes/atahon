import * as Network from 'expo-network';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

let mockListener: (() => void) | undefined;
jest.mock('expo-network', () => ({
  NetworkStateType: { WIFI: 'WIFI', ETHERNET: 'ETHERNET', CELLULAR: 'CELLULAR' },
  getNetworkStateAsync: jest.fn(),
  addNetworkStateListener: jest.fn((fn) => { mockListener = fn; return { remove: jest.fn() }; }),
}));
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///d/',
  makeDirectoryAsync: jest.fn(async () => {}),
  getInfoAsync: jest.fn(async () => ({ exists: true })),
  writeAsStringAsync: jest.fn(async () => {}),
}));
jest.mock('extension-bridge', () => ({
  __esModule: true,
  default: {
    startDownloadService: jest.fn(), stopDownloadService: jest.fn(), updateDownloadNotification: jest.fn(),
    getPageList: jest.fn(async () => [{ index: 0, imageUrl: 'https://x/0' }]),
    downloadPage: jest.fn(async () => {}),
  },
}));
jest.mock('@db/queries/downloads', () => ({
  updateDownloadProgress: jest.fn(async () => {}), markDownloadComplete: jest.fn(async () => {}), markDownloadError: jest.fn(async () => {}),
}));
jest.mock('@db/queries/reader', () => ({ getKnownChapter: jest.fn(async (id) => ({ url: `/${id}` })) }));
jest.mock('@utils/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('@queries/manga', () => ({ mangaKeys: { chapters: () => [] } }));
jest.mock('@queries/downloads', () => ({ downloadKeys: { all: [] } }));

import ExtensionBridge from 'extension-bridge';
import { markDownloadError } from '@db/queries/downloads';
import { useDownloadStore } from '@stores/downloadStore';
import { useSettingsStore } from '@stores/settingsStore';
import { startWorker } from '@utils/downloadWorker';

const network = (type: string) => jest.mocked(Network.getNetworkStateAsync).mockResolvedValue({ type } as never);
const settle = () => new Promise((done) => setTimeout(done, 30));
const statuses = () => useDownloadStore.getState().queue.map((q) => q.status);

it('waits on mobile data, then downloads each chapter once', async () => {
  useSettingsStore.setState({ downloadOnWifiOnly: true, concurrentDownloads: 6 });
  for (const id of [1, 2]) {
    useDownloadStore.getState().enqueue({ id, chapterId: id, mangaId: 1, mangaTitle: 'A', chapterName: `${id}`, sourceId: '1', chapterUrl: '' });
  }

  network('CELLULAR');
  await startWorker();
  await settle();
  expect(ExtensionBridge.getPageList).not.toHaveBeenCalled();
  expect(useDownloadStore.getState().waitingForWifi).toBe(true);

  // Wi-Fi drops again after both chapters have started.
  network('WIFI');
  jest.mocked(ExtensionBridge.getPageList).mockImplementationOnce(async () => { network('CELLULAR'); throw new Error('offline'); });
  mockListener!();
  await settle();
  expect(statuses()).toEqual(['queued', 'queued']);
  expect(markDownloadError).not.toHaveBeenCalled();

  jest.mocked(ExtensionBridge.getPageList).mockClear();
  network('WIFI');
  mockListener!();
  await settle();
  expect(statuses()).toEqual(['completed', 'completed']);
  expect(ExtensionBridge.getPageList).toHaveBeenCalledTimes(2);
  expect(useDownloadStore.getState().waitingForWifi).toBe(false);
});
