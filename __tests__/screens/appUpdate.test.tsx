jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), __esModule: true, useReducedMotion: () => true }));
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '0.7.0' } } }));
jest.mock('extension-bridge', () => ({ __esModule: true, default: { getCpuTypes: () => ['arm64-v8a'] } }));

import { Linking } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppUpdateDialog } from '@components/AppUpdateDialog';
import { useSettingsStore } from '@stores/settingsStore';

const url = 'https://github.com/diogorainhalopes/atahon/releases/download/v0.8.0/Atahon-0.8.0-arm64-v8a.apk';
const fetchMock = jest.fn(async () => ({
  ok: true,
  json: async () => ({ tag_name: 'v0.8.0', html_url: url, assets: [{ name: 'Atahon-0.8.0-arm64-v8a.apk', browser_download_url: url }] }),
}));

beforeEach(() => {
  fetchMock.mockClear();
  global.fetch = fetchMock as unknown as typeof fetch;
  useSettingsStore.setState({ checkForAppUpdates: true, skippedVersion: null });
});

const start = async () => {
  await render(<AppUpdateDialog />);
  await act(async () => {});
};

it('downloads the new version', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await start();
  await fireEvent.press(await screen.findByText('Update'));
  expect(open).toHaveBeenCalledWith(url);
  expect(useSettingsStore.getState().skippedVersion).toBeNull();
});

it('asks again next time, unless told not to for this version', async () => {
  await start();
  await fireEvent.press(await screen.findByText('Not now'));
  expect(useSettingsStore.getState().skippedVersion).toBeNull();

  await start();
  await fireEvent.press(await screen.findByLabelText('Do not show again for this version'));
  await fireEvent.press(screen.getByText('Not now'));
  expect(useSettingsStore.getState().skippedVersion).toBe('0.8.0');

  await start();
  expect(screen.queryByText('Atahon 0.8.0 is out')).toBeNull();
});

it('does not ask GitHub when it is turned off', async () => {
  useSettingsStore.setState({ checkForAppUpdates: false });
  await start();
  expect(fetchMock).not.toHaveBeenCalled();
});
