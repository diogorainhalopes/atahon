jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: ({ children }: { children: unknown }) => children }));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(), hideAsync: jest.fn() }));
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-router', () => ({ Stack: Object.assign(() => null, { Screen: () => null }) }));
jest.mock('@db/client', () => ({ runMigrations: jest.fn() }));
jest.mock('@db/queries/downloads', () => ({ restoreQueueOnStartup: jest.fn(async () => []) }));
jest.mock('@/library/cleanUpDownloads', () => ({ deleteReadDownloads: jest.fn(async () => {}) }));
jest.mock('@/library/backgroundTask', () => ({ scheduleLibraryUpdates: jest.fn(async () => {}) }));
jest.mock('@utils/downloadWorker', () => ({ startWorker: jest.fn(), stopWorker: jest.fn() }));
jest.mock('@components/CoverFlight', () => ({ CoverFlightHost: () => null }));
jest.mock('@components/AppUpdateDialog', () => ({ AppUpdateDialog: () => null }));
jest.mock('@components/MigrationErrorScreen', () => ({ MigrationErrorScreen: () => null }));
jest.mock('extension-bridge', () => ({ __esModule: true, default: { getInstalledExtensions: jest.fn() } }));

import { render, waitFor } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import ExtensionBridge from 'extension-bridge';
import { runMigrations } from '@db/client';
import { restoreQueueOnStartup } from '@db/queries/downloads';
import { deleteReadDownloads } from '@/library/cleanUpDownloads';
import { useDownloadStore } from '@stores/downloadStore';
import { startWorker } from '@utils/downloadWorker';
import RootLayout from '../../app/_layout';

beforeEach(() => jest.clearAllMocks());

it('shows the app and resumes downloads while extensions are still loading', async () => {
  jest.mocked(ExtensionBridge.getInstalledExtensions).mockReturnValue(new Promise(() => {}));
  const item = { chapterId: 7, mangaId: 1, mangaTitle: 'A', chapterName: 'Chapter 1', sourceId: '1', chapterUrl: '/1' };
  jest.mocked(restoreQueueOnStartup).mockResolvedValue([item]);

  await render(<RootLayout />);

  await waitFor(() => expect(startWorker).toHaveBeenCalledTimes(1));
  expect(SplashScreen.hideAsync).toHaveBeenCalled();
  expect(deleteReadDownloads).toHaveBeenCalledTimes(1);
  expect(useDownloadStore.getState().queue).toMatchObject([{ id: 7, ...item, status: 'queued' }]);
});

it('starts nothing when the database could not be brought up to date', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.mocked(runMigrations).mockImplementationOnce(() => {
    throw new Error('broken');
  });

  await render(<RootLayout />);

  expect(SplashScreen.hideAsync).toHaveBeenCalled();
  expect(ExtensionBridge.getInstalledExtensions).not.toHaveBeenCalled();
  expect(deleteReadDownloads).not.toHaveBeenCalled();
  expect(restoreQueueOnStartup).not.toHaveBeenCalled();
});
