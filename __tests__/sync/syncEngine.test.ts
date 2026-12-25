jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../src/sync/fileTransport', () => {
  const actual = jest.requireActual('../../src/sync/fileTransport');
  return {
    ...actual,
    listRemoteSyncFiles: jest.fn(),
    readSnapshotFile: jest.fn(),
    writeSnapshotFile: jest.fn(),
  };
});
jest.mock('../../src/db/queries/sync', () => ({
  loadLocalState: jest.fn(),
  applyMergePlan: jest.fn(),
  pruneTombstones: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../src/sync/snapshot', () => {
  const actual = jest.requireActual('../../src/sync/snapshot');
  return { ...actual, buildSnapshot: jest.fn() };
});

import { exportIfDirty, importFromFolder, runSync } from '../../src/sync/syncEngine';
import { useSyncStore } from '../../src/stores/syncStore';
import {
  listRemoteSyncFiles,
  readSnapshotFile,
  writeSnapshotFile,
  SyncFileError,
} from '../../src/sync/fileTransport';
import { loadLocalState, applyMergePlan } from '../../src/db/queries/sync';
import { buildSnapshot } from '../../src/sync/snapshot';
import type { LocalState } from '../../src/sync/merge';
import type { SyncSnapshot } from '../../src/sync/types';

const mockList = listRemoteSyncFiles as jest.Mock;
const mockRead = readSnapshotFile as jest.Mock;
const mockWrite = writeSnapshotFile as jest.Mock;
const mockLoadLocal = loadLocalState as jest.Mock;
const mockApply = applyMergePlan as jest.Mock;
const mockBuild = buildSnapshot as jest.Mock;

function emptyLocal(): LocalState {
  return {
    manga: [],
    categories: [],
    historyKeys: new Set(),
    repoUrls: new Set(),
    tombstones: [],
  };
}

function makeSnapshot(overrides: Partial<SyncSnapshot> = {}): SyncSnapshot {
  return {
    schemaVersion: 1,
    deviceId: 'b'.repeat(32),
    deviceName: 'Tablet',
    exportedAt: 5000,
    library: [],
    history: [],
    tombstones: [],
    categories: [],
    extensionRepos: [],
    installedExtensions: [],
    ...overrides,
  };
}

describe('syncEngine', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useSyncStore.setState({
      deviceId: 'a'.repeat(32),
      deviceName: 'Phone',
      folderUri: 'content://tree/sync',
      cursors: {},
      remoteDevices: {},
      remoteExtensions: [],
      lastExportAt: null,
      lastExportHash: null,
      lastError: null,
    });
    mockLoadLocal.mockResolvedValue(emptyLocal());
    mockApply.mockResolvedValue(undefined);
  });

  describe('importFromFolder', () => {
    it('does nothing when no folder is configured', async () => {
      useSyncStore.setState({ folderUri: null });
      expect(await importFromFolder()).toBe(0);
      expect(mockList).not.toHaveBeenCalled();
    });

    it('imports newer snapshots, applies the merge, and advances the cursor', async () => {
      const snap = makeSnapshot();
      mockList.mockResolvedValue([{ uri: 'content://f1', deviceId: snap.deviceId }]);
      mockRead.mockResolvedValue(snap);

      const imported = await importFromFolder();

      expect(imported).toBe(1);
      expect(mockApply).toHaveBeenCalledTimes(1);
      expect(useSyncStore.getState().cursors[snap.deviceId]).toBe(5000);
      expect(useSyncStore.getState().remoteDevices[snap.deviceId].deviceName).toBe('Tablet');
    });

    it('skips snapshots already imported (cursor unchanged, no merge)', async () => {
      const snap = makeSnapshot();
      useSyncStore.setState({ cursors: { [snap.deviceId]: 5000 } });
      mockList.mockResolvedValue([{ uri: 'content://f1', deviceId: snap.deviceId }]);
      mockRead.mockResolvedValue(snap);

      expect(await importFromFolder()).toBe(0);
      expect(mockApply).not.toHaveBeenCalled();
    });

    it('isolates corrupt files: logs, records error, does not advance cursor, continues', async () => {
      const good = makeSnapshot({ deviceId: 'c'.repeat(32) });
      mockList.mockResolvedValue([
        { uri: 'content://bad', deviceId: 'b'.repeat(32) },
        { uri: 'content://good', deviceId: good.deviceId },
      ]);
      mockRead.mockImplementation(async (uri: string) => {
        if (uri === 'content://bad') throw new SyncFileError('Corrupt sync file: nope');
        return good;
      });

      const imported = await importFromFolder();

      expect(imported).toBe(1);
      expect(useSyncStore.getState().cursors['b'.repeat(32)]).toBeUndefined();
      expect(useSyncStore.getState().cursors[good.deviceId]).toBe(5000);
      expect(useSyncStore.getState().lastError).toContain('Corrupt');
    });

    it('collects remote extensions from imported snapshots', async () => {
      const snap = makeSnapshot({
        installedExtensions: [{ pkgName: 'eu.kanade.en.x', versionName: '1.4.2' }],
      });
      mockList.mockResolvedValue([{ uri: 'content://f1', deviceId: snap.deviceId }]);
      mockRead.mockResolvedValue(snap);

      await importFromFolder();

      expect(useSyncStore.getState().remoteExtensions).toEqual([
        { pkgName: 'eu.kanade.en.x', versionName: '1.4.2', deviceName: 'Tablet' },
      ]);
    });

    it('invalidates queries after a successful import', async () => {
      const snap = makeSnapshot();
      mockList.mockResolvedValue([{ uri: 'content://f1', deviceId: snap.deviceId }]);
      mockRead.mockResolvedValue(snap);
      const queryClient = { invalidateQueries: jest.fn() };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await importFromFolder(queryClient as any);

      expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['manga'] });
      expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['categories'] });
      expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['history'] });
    });
  });

  describe('exportIfDirty', () => {
    it('writes the snapshot and records the content hash on first export', async () => {
      mockBuild.mockResolvedValue(makeSnapshot({ deviceId: 'a'.repeat(32) }));

      expect(await exportIfDirty()).toBe(true);
      expect(mockWrite).toHaveBeenCalledTimes(1);
      expect(useSyncStore.getState().lastExportHash).not.toBeNull();
    });

    it('skips the write when content is unchanged', async () => {
      mockBuild.mockResolvedValue(makeSnapshot({ deviceId: 'a'.repeat(32) }));
      await exportIfDirty();
      mockWrite.mockClear();

      // Same content, later export time — must still be considered clean
      mockBuild.mockResolvedValue(makeSnapshot({ deviceId: 'a'.repeat(32), exportedAt: 9999 }));
      expect(await exportIfDirty()).toBe(false);
      expect(mockWrite).not.toHaveBeenCalled();
    });

    it('writes again when content changed', async () => {
      mockBuild.mockResolvedValue(makeSnapshot({ deviceId: 'a'.repeat(32) }));
      await exportIfDirty();
      mockWrite.mockClear();

      mockBuild.mockResolvedValue(
        makeSnapshot({
          deviceId: 'a'.repeat(32),
          extensionRepos: [{ url: 'https://a', name: 'A', enabled: true }],
        }),
      );
      expect(await exportIfDirty()).toBe(true);
      expect(mockWrite).toHaveBeenCalledTimes(1);
    });

    it('does nothing when no folder is configured', async () => {
      useSyncStore.setState({ folderUri: null });
      expect(await exportIfDirty()).toBe(false);
      expect(mockBuild).not.toHaveBeenCalled();
    });
  });

  describe('runSync', () => {
    it('debounces automatic runs but honors force', async () => {
      mockList.mockResolvedValue([]);
      mockBuild.mockResolvedValue(makeSnapshot({ deviceId: 'a'.repeat(32) }));

      await runSync(undefined, { force: true });
      expect(mockList).toHaveBeenCalledTimes(1);

      await runSync(); // within debounce window — skipped
      expect(mockList).toHaveBeenCalledTimes(1);

      await runSync(undefined, { force: true }); // forced — runs
      expect(mockList).toHaveBeenCalledTimes(2);
    });
  });
});
