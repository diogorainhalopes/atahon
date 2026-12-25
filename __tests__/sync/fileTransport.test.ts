jest.mock('expo-file-system/legacy', () => ({
  StorageAccessFramework: {
    readDirectoryAsync: jest.fn(),
    readAsStringAsync: jest.fn(),
    writeAsStringAsync: jest.fn(),
    createFileAsync: jest.fn(),
  },
  EncodingType: { Base64: 'base64', UTF8: 'utf8' },
}));

import {
  decodeSnapshot,
  encodeSnapshot,
  listRemoteSyncFiles,
  parseSyncFileName,
  SchemaTooNewError,
  syncFileName,
  SyncFileError,
} from '../../src/sync/fileTransport';
import { SYNC_SCHEMA_VERSION, type SyncSnapshot } from '../../src/sync/types';
import { StorageAccessFramework } from 'expo-file-system/legacy';

function makeSnapshot(): SyncSnapshot {
  return {
    schemaVersion: SYNC_SCHEMA_VERSION,
    deviceId: 'a'.repeat(32),
    deviceName: 'Phone',
    exportedAt: 1752300000,
    library: [],
    history: [],
    tombstones: [],
    categories: [],
    extensionRepos: [],
    installedExtensions: [],
  };
}

describe('snapshot codec', () => {
  it('round-trips a snapshot through gzip + base64', () => {
    const snapshot = makeSnapshot();
    const decoded = decodeSnapshot(encodeSnapshot(snapshot));
    expect(decoded).toEqual(snapshot);
  });

  it('throws SyncFileError on corrupt data', () => {
    expect(() => decodeSnapshot('not base64 at all!!!')).toThrow(SyncFileError);
    // valid base64 of garbage bytes — fails gzip
    expect(() => decodeSnapshot(btoa('garbage'))).toThrow(SyncFileError);
    // truncated gzip stream — fails CRC/inflate
    const valid = encodeSnapshot(makeSnapshot());
    expect(() => decodeSnapshot(valid.slice(0, Math.floor(valid.length / 2)))).toThrow(SyncFileError);
  });

  it('throws SchemaTooNewError for snapshots from a newer app version', () => {
    const snapshot = { ...makeSnapshot(), schemaVersion: SYNC_SCHEMA_VERSION + 1 };
    expect(() => decodeSnapshot(encodeSnapshot(snapshot))).toThrow(SchemaTooNewError);
  });

  it('rejects structurally invalid snapshots', () => {
    const bad = { schemaVersion: SYNC_SCHEMA_VERSION, deviceId: 'x' } as unknown as SyncSnapshot;
    expect(() => decodeSnapshot(encodeSnapshot(bad))).toThrow(SyncFileError);
  });
});

describe('sync file naming', () => {
  it('builds and parses the per-device file name', () => {
    const deviceId = 'ab'.repeat(16);
    expect(syncFileName(deviceId)).toBe(`atahon-${deviceId}.sync.gz`);
    expect(parseSyncFileName(syncFileName(deviceId))).toBe(deviceId);
  });

  it('rejects foreign file names', () => {
    expect(parseSyncFileName('notes.txt')).toBeNull();
    expect(parseSyncFileName('atahon-xyz.sync.gz')).toBeNull();
    expect(parseSyncFileName('atahon-.sync.gz')).toBeNull();
  });
});

describe('listRemoteSyncFiles', () => {
  const readDirectoryAsync = StorageAccessFramework.readDirectoryAsync as jest.Mock;

  it('lists other devices sync files, skipping own and foreign files', async () => {
    const own = 'a'.repeat(32);
    const other = 'b'.repeat(32);
    readDirectoryAsync.mockResolvedValue([
      `content://tree/x/document/primary%3Async%2Fatahon-${own}.sync.gz`,
      `content://tree/x/document/primary%3Async%2Fatahon-${other}.sync.gz`,
      'content://tree/x/document/primary%3Async%2Fnotes.txt',
    ]);

    const files = await listRemoteSyncFiles('content://tree/x', own);
    expect(files).toEqual([
      {
        uri: `content://tree/x/document/primary%3Async%2Fatahon-${other}.sync.gz`,
        deviceId: other,
      },
    ]);
  });
});
