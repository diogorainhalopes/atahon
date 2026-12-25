// File transport for folder-based sync. Each device writes only its own
// `atahon-<deviceId>.sync.gz` and reads everyone else's, so folder-sync tools
// (Syncthing, Nextcloud, Drive) never see concurrent writes to one file.
// Partial files (caught mid-sync) fail gzip's CRC and surface as SyncFileError.

import * as FileSystem from 'expo-file-system/legacy';
import pako from 'pako';
import { SYNC_SCHEMA_VERSION, type SyncSnapshot } from './types';

const SAF = FileSystem.StorageAccessFramework;

export class SyncFileError extends Error {}
export class SchemaTooNewError extends SyncFileError {}

// ─── Naming ───────────────────────────────────────────────────────────────────

const FILE_NAME_PATTERN = /^atahon-([0-9a-f]{32})\.sync\.gz$/;

export function syncFileName(deviceId: string): string {
  return `atahon-${deviceId}.sync.gz`;
}

export function parseSyncFileName(name: string): string | null {
  const match = FILE_NAME_PATTERN.exec(name);
  return match ? match[1] : null;
}

function fileNameFromUri(uri: string): string {
  const decoded = decodeURIComponent(uri);
  const slash = decoded.lastIndexOf('/');
  return slash >= 0 ? decoded.slice(slash + 1) : decoded;
}

// ─── Codec ────────────────────────────────────────────────────────────────────

const BASE64_CHUNK = 8192;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + BASE64_CHUNK));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function encodeSnapshot(snapshot: SyncSnapshot): string {
  return bytesToBase64(pako.gzip(JSON.stringify(snapshot)));
}

function validateSnapshot(value: unknown): SyncSnapshot {
  const s = value as Partial<SyncSnapshot> | null;
  if (typeof s !== 'object' || s === null || typeof s.schemaVersion !== 'number') {
    throw new SyncFileError('Not a sync snapshot');
  }
  if (s.schemaVersion > SYNC_SCHEMA_VERSION) {
    throw new SchemaTooNewError(
      `Snapshot schema v${s.schemaVersion} is newer than this app supports (v${SYNC_SCHEMA_VERSION})`,
    );
  }
  if (typeof s.deviceId !== 'string' || typeof s.exportedAt !== 'number') {
    throw new SyncFileError('Snapshot missing device identity');
  }
  for (const field of [
    'library',
    'history',
    'tombstones',
    'categories',
    'extensionRepos',
    'installedExtensions',
  ] as const) {
    if (!Array.isArray(s[field])) {
      throw new SyncFileError(`Snapshot field "${field}" is missing or invalid`);
    }
  }
  return s as SyncSnapshot;
}

export function decodeSnapshot(base64: string): SyncSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(pako.ungzip(base64ToBytes(base64), { to: 'string' }));
  } catch (e) {
    if (e instanceof SyncFileError) throw e;
    throw new SyncFileError(`Corrupt sync file: ${e instanceof Error ? e.message : String(e)}`);
  }
  return validateSnapshot(parsed);
}

// ─── SAF folder access ────────────────────────────────────────────────────────

export interface RemoteSyncFile {
  uri: string;
  deviceId: string;
}

export async function listRemoteSyncFiles(
  folderUri: string,
  ownDeviceId: string,
): Promise<RemoteSyncFile[]> {
  const uris = await SAF.readDirectoryAsync(folderUri);
  const files: RemoteSyncFile[] = [];
  for (const uri of uris) {
    const deviceId = parseSyncFileName(fileNameFromUri(uri));
    if (deviceId && deviceId !== ownDeviceId) {
      files.push({ uri, deviceId });
    }
  }
  return files;
}

export async function readSnapshotFile(uri: string): Promise<SyncSnapshot> {
  const base64 = await SAF.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return decodeSnapshot(base64);
}

/** Writes (or overwrites) this device's own snapshot file in the sync folder. */
export async function writeSnapshotFile(
  folderUri: string,
  deviceId: string,
  encoded: string,
): Promise<void> {
  const fileName = syncFileName(deviceId);
  const uris = await SAF.readDirectoryAsync(folderUri);
  let target = uris.find((uri) => fileNameFromUri(uri) === fileName);
  if (!target) {
    // octet-stream so Android doesn't append its own extension to the name
    target = await SAF.createFileAsync(folderUri, fileName, 'application/octet-stream');
  }
  await SAF.writeAsStringAsync(target, encoded, {
    encoding: FileSystem.EncodingType.Base64,
  });
}
