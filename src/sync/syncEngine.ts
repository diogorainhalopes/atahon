// Sync orchestrator: scans the sync folder for other devices' snapshots,
// merges newer ones into the local DB, and exports this device's snapshot
// when its content changed. All I/O lives in fileTransport and
// db/queries/sync; this module only sequences it.

import type { QueryClient } from '@tanstack/react-query';
import { useSyncStore, type RemoteExtensionInfo } from '@stores/syncStore';
import { Logger } from '@utils/logger';
import { computeMerge } from './merge';
import { buildSnapshot } from './snapshot';
import {
  listRemoteSyncFiles,
  readSnapshotFile,
  writeSnapshotFile,
  encodeSnapshot,
  SchemaTooNewError,
} from './fileTransport';
import type { SyncSnapshot } from './types';

const MIN_AUTO_RUN_INTERVAL_MS = 30_000;
let lastAutoRunAt = 0;

export function isSyncConfigured(): boolean {
  return useSyncStore.getState().folderUri !== null;
}

// exportedAt changes every export; hash the rest so identical content is a no-op
function contentHash(snapshot: SyncSnapshot): string {
  const canonical = JSON.stringify({ ...snapshot, exportedAt: 0 });
  let hash = 5381;
  for (let i = 0; i < canonical.length; i++) {
    hash = ((hash << 5) + hash + canonical.charCodeAt(i)) >>> 0;
  }
  return `${hash.toString(16)}:${canonical.length}`;
}

// Lazy-required so importing this module never pulls in the DB/native layer
// (keeps the engine testable and startup cheap).
function dbSync(): typeof import('@db/queries/sync') {
  return require('@db/queries/sync');
}

async function importOne(snapshot: SyncSnapshot): Promise<void> {
  const { loadLocalState, applyMergePlan } = dbSync();
  const local = await loadLocalState(snapshot);
  const plan = computeMerge(local, snapshot);
  await applyMergePlan(plan);
}

/**
 * Imports every remote snapshot newer than its device cursor.
 * Returns how many devices were imported. Per-file failures are isolated:
 * logged, surfaced via lastError, cursor left untouched (retried next run).
 */
export async function importFromFolder(queryClient?: QueryClient): Promise<number> {
  const store = useSyncStore.getState();
  if (!store.folderUri) return 0;

  const files = await listRemoteSyncFiles(store.folderUri, store.deviceId);
  const remoteExtensions: RemoteExtensionInfo[] = [];
  let imported = 0;

  for (const file of files) {
    try {
      const snapshot = await readSnapshotFile(file.uri);
      for (const ext of snapshot.installedExtensions) {
        remoteExtensions.push({ ...ext, deviceName: snapshot.deviceName });
      }

      const cursor = useSyncStore.getState().cursors[snapshot.deviceId] ?? -1;
      const previous = useSyncStore.getState().remoteDevices[snapshot.deviceId];
      if (snapshot.exportedAt <= cursor) {
        useSyncStore.getState().recordRemoteDevice({
          deviceId: snapshot.deviceId,
          deviceName: snapshot.deviceName,
          lastSeenExportedAt: snapshot.exportedAt,
          lastImportedAt: previous?.lastImportedAt ?? 0,
        });
        continue;
      }

      await importOne(snapshot);
      useSyncStore.getState().setCursor(snapshot.deviceId, snapshot.exportedAt);
      useSyncStore.getState().recordRemoteDevice({
        deviceId: snapshot.deviceId,
        deviceName: snapshot.deviceName,
        lastSeenExportedAt: snapshot.exportedAt,
        lastImportedAt: Math.floor(Date.now() / 1000),
      });
      imported++;
    } catch (e) {
      const message =
        e instanceof SchemaTooNewError
          ? 'A device is running a newer Atahon — update this device to sync with it.'
          : e instanceof Error
            ? e.message
            : String(e);
      Logger.warn('Sync', `Skipping ${file.uri}:`, message);
      useSyncStore.getState().setLastError(message);
    }
  }

  useSyncStore.getState().setRemoteExtensions(remoteExtensions);

  if (imported > 0 && queryClient) {
    queryClient.invalidateQueries({ queryKey: ['manga'] });
    queryClient.invalidateQueries({ queryKey: ['categories'] });
    queryClient.invalidateQueries({ queryKey: ['history'] });
  }

  return imported;
}

/** Exports this device's snapshot unless its content is unchanged since the last export. */
export async function exportIfDirty(opts?: { force?: boolean }): Promise<boolean> {
  const store = useSyncStore.getState();
  if (!store.folderUri) return false;

  const snapshot = await buildSnapshot(store.deviceId, store.deviceName);
  const hash = contentHash(snapshot);
  if (!opts?.force && hash === store.lastExportHash) return false;

  await writeSnapshotFile(store.folderUri, store.deviceId, encodeSnapshot(snapshot));
  useSyncStore.getState().markExported(snapshot.exportedAt, hash);
  return true;
}

/** Full sync pass: import newer remote snapshots, then export if dirty. */
export async function runSync(
  queryClient?: QueryClient,
  opts?: { force?: boolean },
): Promise<void> {
  if (!isSyncConfigured()) return;

  const now = Date.now();
  if (!opts?.force && now - lastAutoRunAt < MIN_AUTO_RUN_INTERVAL_MS) return;
  lastAutoRunAt = now;

  useSyncStore.getState().setLastError(null);
  try {
    await importFromFolder(queryClient);
    await exportIfDirty(opts);
    await dbSync().pruneTombstones();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    Logger.error('Sync', 'Sync run failed:', message);
    useSyncStore.getState().setLastError(message);
  }
}
