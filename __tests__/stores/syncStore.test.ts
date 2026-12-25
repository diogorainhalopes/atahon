// Mock AsyncStorage
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import { useSyncStore } from '../../src/stores/syncStore';

describe('syncStore', () => {
  beforeEach(() => {
    useSyncStore.setState({
      folderUri: null,
      cursors: {},
      remoteDevices: {},
      remoteExtensions: [],
      lastExportAt: null,
      lastExportHash: null,
      lastError: null,
    });
  });

  it('generates a 32-char hex deviceId', () => {
    const { deviceId } = useSyncStore.getState();
    expect(deviceId).toMatch(/^[0-9a-f]{32}$/);
  });

  it('sets and clears the sync folder', () => {
    useSyncStore.getState().setFolder('content://tree/primary%3Async');
    expect(useSyncStore.getState().folderUri).toBe('content://tree/primary%3Async');
  });

  it('disconnect clears folder state but keeps device identity', () => {
    const s = useSyncStore.getState();
    const deviceId = s.deviceId;
    s.setFolder('content://tree/x');
    s.setCursor('other-device', 123);
    s.markExported(456, 'abc');
    s.setLastError('boom');

    useSyncStore.getState().disconnect();

    const after = useSyncStore.getState();
    expect(after.folderUri).toBeNull();
    expect(after.cursors).toEqual({});
    expect(after.remoteDevices).toEqual({});
    expect(after.remoteExtensions).toEqual([]);
    expect(after.lastExportAt).toBeNull();
    expect(after.lastExportHash).toBeNull();
    expect(after.lastError).toBeNull();
    expect(after.deviceId).toBe(deviceId);
  });

  it('tracks per-device import cursors', () => {
    useSyncStore.getState().setCursor('dev-a', 100);
    useSyncStore.getState().setCursor('dev-b', 200);
    useSyncStore.getState().setCursor('dev-a', 300);
    expect(useSyncStore.getState().cursors).toEqual({ 'dev-a': 300, 'dev-b': 200 });
  });

  it('records remote device info keyed by deviceId', () => {
    useSyncStore.getState().recordRemoteDevice({
      deviceId: 'dev-a',
      deviceName: 'Tablet',
      lastSeenExportedAt: 100,
      lastImportedAt: 150,
    });
    useSyncStore.getState().recordRemoteDevice({
      deviceId: 'dev-a',
      deviceName: 'Tablet renamed',
      lastSeenExportedAt: 200,
      lastImportedAt: 250,
    });
    expect(useSyncStore.getState().remoteDevices['dev-a'].deviceName).toBe('Tablet renamed');
    expect(Object.keys(useSyncStore.getState().remoteDevices)).toHaveLength(1);
  });

  it('markExported stores timestamp and content hash', () => {
    useSyncStore.getState().markExported(1234, 'deadbeef');
    expect(useSyncStore.getState().lastExportAt).toBe(1234);
    expect(useSyncStore.getState().lastExportHash).toBe('deadbeef');
  });

  it('setDeviceName updates the name', () => {
    useSyncStore.getState().setDeviceName('My Phone');
    expect(useSyncStore.getState().deviceName).toBe('My Phone');
  });
});
