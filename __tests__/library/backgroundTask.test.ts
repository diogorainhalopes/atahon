jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('expo-background-task', () => ({ registerTaskAsync: jest.fn(), unregisterTaskAsync: jest.fn(), BackgroundTaskResult: {} }));
jest.mock('expo-battery', () => ({ BatteryState: { UNPLUGGED: 1, CHARGING: 2, FULL: 3 }, getBatteryStateAsync: jest.fn(async () => 2) }));
jest.mock('@utils/downloadNetwork', () => ({ onWifi: jest.fn(async () => true) }));
jest.mock('@db/client', () => ({ runMigrations: jest.fn() }));
jest.mock('@queries/manga', () => ({ mangaKeys: { all: [] } }));
jest.mock('@db/queries/manga', () => ({ getLibraryManga: jest.fn() }));
jest.mock('@/library/refreshChapters', () => ({ refreshChapters: jest.fn() }));
jest.mock('extension-bridge', () => ({
  __esModule: true,
  default: {
    getInstalledExtensions: jest.fn(async () => []),
    loadInstalledExtensions: jest.fn(async () => [{ sources: [{ id: 'good' }, { id: 'down' }] }]),
    notifyNewChapters: jest.fn(async () => {}),
  },
}));

import * as Battery from 'expo-battery';
import ExtensionBridge from 'extension-bridge';
import { getLibraryManga } from '@db/queries/manga';
import { checkForNewChapters } from '@/library/backgroundTask';
import { refreshChapters } from '@/library/refreshChapters';
import { useSettingsStore } from '@stores/settingsStore';
import { onWifi } from '@utils/downloadNetwork';

const HOUR = 3600;
const now = Math.floor(Date.now() / 1000);
const manga = (id: number, sourceId: string, hoursAgo: number | null) =>
  ({ id, sourceId, title: `Manga ${id}`, lastUpdatedAt: hoursAgo === null ? null : now - hoursAgo * HOUR });
const checked = () => jest.mocked(refreshChapters).mock.calls.map(([m]) => m.id);

beforeEach(() => {
  jest.clearAllMocks();
  useSettingsStore.setState({ libraryUpdateInterval: 12, updateOnWifiOnly: false, updateWhileChargingOnly: false });
  jest.mocked(refreshChapters).mockResolvedValue([]);
});

it('checks what is due, oldest first, and tells what is new', async () => {
  jest.mocked(getLibraryManga).mockResolvedValue([
    manga(1, 'good', 13), manga(2, 'good', 2), manga(3, 'good', 40), manga(4, 'gone', 40), manga(5, 'good', null),
  ] as never);
  jest.mocked(refreshChapters).mockImplementation(async (m) =>
    (m.id === 3 ? [{ name: 'Chapter 9' }] : m.id === 1 ? [{}, {}] : [{}, {}, {}]) as never);

  await checkForNewChapters();

  expect(checked()).toEqual([5, 3, 1]);
  // Manga 5 was never checked, so its first list is not news.
  expect(ExtensionBridge.notifyNewChapters).toHaveBeenCalledWith('3 new chapters', ['Manga 3: Chapter 9', 'Manga 1: 2 chapters']);
});

it('leaves a source that is down and still checks the others', async () => {
  jest.mocked(getLibraryManga).mockResolvedValue([
    ...[1, 2, 3, 4, 5].map((id) => manga(id, 'down', 20)), manga(6, 'good', 20),
  ] as never);
  jest.mocked(refreshChapters).mockImplementation(async (m) => {
    if (m.sourceId === 'down') throw new Error('HTTP 503');
    return [{ name: 'Chapter 2' }] as never;
  });

  await checkForNewChapters();

  expect(checked().filter((id) => id < 6)).toEqual([1, 2, 3]);
  expect(ExtensionBridge.notifyNewChapters).toHaveBeenCalledWith('1 new chapter', ['Manga 6: Chapter 2']);
});

it('waits for Wi-Fi and for a charger when asked to, and does nothing when off', async () => {
  jest.mocked(getLibraryManga).mockResolvedValue([manga(1, 'good', 20)] as never);

  useSettingsStore.setState({ updateOnWifiOnly: true });
  jest.mocked(onWifi).mockResolvedValueOnce(false);
  await checkForNewChapters();
  useSettingsStore.setState({ updateWhileChargingOnly: true });
  jest.mocked(Battery.getBatteryStateAsync).mockResolvedValueOnce(1);
  await checkForNewChapters();
  useSettingsStore.setState({ libraryUpdateInterval: 0 });
  await checkForNewChapters();
  expect(checked()).toEqual([]);

  useSettingsStore.setState({ libraryUpdateInterval: 12 });
  await checkForNewChapters();
  expect(checked()).toEqual([1]);
});
