// Pure presentation helpers for sync UI — kept out of the screens so they
// stay unit-testable (no react-native-testing-library in this repo).

import type { RemoteExtensionInfo } from '@stores/syncStore';

/** Human-readable folder name from a SAF tree URI. */
export function folderDisplayName(uri: string): string {
  // Split before decoding — the encoded document id may itself contain %2F ("/")
  const tail = decodeURIComponent(uri.slice(uri.lastIndexOf('/') + 1));
  // Typical documents-provider ids look like "primary:Sync/Atahon"
  const colon = tail.indexOf(':');
  return colon >= 0 ? tail.slice(colon + 1) || tail : tail;
}

/** Relative time for sync status rows. `now` is injectable for tests. */
export function formatSyncTime(
  unixSeconds: number | null,
  now: number = Math.floor(Date.now() / 1000),
): string {
  if (unixSeconds === null || unixSeconds === 0) return 'Never';
  const elapsed = now - unixSeconds;
  if (elapsed < 60) return 'Just now';
  if (elapsed < 3600) return `${Math.floor(elapsed / 60)} min ago`;
  if (elapsed < 24 * 3600) return `${Math.floor(elapsed / 3600)} h ago`;
  return new Date(unixSeconds * 1000).toLocaleDateString();
}

/** Extensions installed on other devices but not here, deduped by package. */
export function missingRemoteExtensions(
  remote: RemoteExtensionInfo[],
  installedPkgNames: Set<string>,
): RemoteExtensionInfo[] {
  const seen = new Set<string>();
  const result: RemoteExtensionInfo[] = [];
  for (const ext of remote) {
    if (installedPkgNames.has(ext.pkgName) || seen.has(ext.pkgName)) continue;
    seen.add(ext.pkgName);
    result.push(ext);
  }
  return result;
}
