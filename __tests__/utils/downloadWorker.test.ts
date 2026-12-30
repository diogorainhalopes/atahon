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
import { markDownloadComplete, markDownloadError, updateDownloadProgress } from '@db/queries/downloads';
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

describe('the pages of a chapter', () => {
  let started: number[];
  let finish: Map<number, (error?: Error) => void>;

  /** Starts a chapter of `count` pages. Each page then waits until `end` is called for it. */
  async function start(count: number) {
    started = [];
    finish = new Map();
    network('WIFI');
    useDownloadStore.setState({ queue: [], cancelledChapterIds: new Set() });
    jest.mocked(markDownloadError).mockClear();
    jest.mocked(markDownloadComplete).mockClear();
    jest.mocked(ExtensionBridge.getPageList).mockResolvedValueOnce(
      Array.from({ length: count }, (_, index) => ({ index, url: '', imageUrl: `https://x/${index}` })),
    );
    jest.mocked(ExtensionBridge.downloadPage).mockImplementation((_source, page) => {
      started.push(page.index);
      return new Promise<void>((resolve, reject) => {
        finish.set(page.index, (error) => (error ? reject(error) : resolve()));
      });
    });
    useDownloadStore.getState().enqueue({ id: 9, chapterId: 9, mangaId: 1, mangaTitle: 'A', chapterName: '9', sourceId: '1', chapterUrl: '' });
    await startWorker();
    await settle();
  }
  const end = async (index: number, error?: Error) => {
    finish.get(index)!(error);
    await settle();
  };

  it('starts the next page as soon as one is done, three at a time', async () => {
    await start(5);
    expect(started).toEqual([0, 1, 2]);
    await end(1);
    expect(started).toEqual([0, 1, 2, 3]);
    await end(3);
    expect(started).toEqual([0, 1, 2, 3, 4]);
    expect(useDownloadStore.getState().queue[0].progress).toBeCloseTo(0.4);
    await end(4);
    await end(2);
    expect(markDownloadComplete).not.toHaveBeenCalled();
    await end(0);
    expect(markDownloadComplete).toHaveBeenCalledWith(9);
    expect(statuses()).toEqual(['completed']);
  });

  it('starts no page after one failed, and waits for the others before the chapter fails', async () => {
    await start(6);
    await end(1, new Error('broken'));
    await end(0);
    expect(started).toEqual([0, 1, 2]);
    expect(markDownloadError).not.toHaveBeenCalled();
    await end(2, new Error('later'));
    expect(markDownloadError).toHaveBeenCalledWith(9, 'broken');
    expect(statuses()).toEqual(['error']);
  });

  it('starts no page after the chapter was cancelled', async () => {
    await start(6);
    useDownloadStore.getState().markCancelled(9);
    jest.mocked(updateDownloadProgress).mockClear();
    for (const page of [0, 1, 2]) await end(page);
    expect(started).toEqual([0, 1, 2]);
    expect(updateDownloadProgress).not.toHaveBeenCalled();
    expect(markDownloadError).not.toHaveBeenCalled();
    expect(markDownloadComplete).not.toHaveBeenCalled();
  });

  it('starts no page without Wi-Fi, and queues the chapter again', async () => {
    await start(6);
    network('CELLULAR');
    for (const page of [0, 1, 2]) await end(page);
    expect(started).toEqual([0, 1, 2]);
    expect(statuses()).toEqual(['queued']);
    expect(markDownloadError).not.toHaveBeenCalled();
  });
});
