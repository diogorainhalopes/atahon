import {
  folderDisplayName,
  formatSyncTime,
  missingRemoteExtensions,
} from '../../src/sync/display';

describe('folderDisplayName', () => {
  it('shows the human-readable tail of a SAF tree URI', () => {
    expect(folderDisplayName('content://com.android.externalstorage.documents/tree/primary%3ASync%2FAtahon')).toBe(
      'Sync/Atahon',
    );
    expect(folderDisplayName('content://com.android.externalstorage.documents/tree/primary%3ASync')).toBe('Sync');
  });

  it('falls back to the decoded URI tail for unusual providers', () => {
    expect(folderDisplayName('content://provider/tree/abc123')).toBe('abc123');
  });
});

describe('formatSyncTime', () => {
  const now = 1_752_300_000;

  it('handles never', () => {
    expect(formatSyncTime(null, now)).toBe('Never');
  });

  it('formats recent times relatively', () => {
    expect(formatSyncTime(now - 10, now)).toBe('Just now');
    expect(formatSyncTime(now - 5 * 60, now)).toBe('5 min ago');
    expect(formatSyncTime(now - 3 * 3600, now)).toBe('3 h ago');
  });

  it('formats older times as dates', () => {
    const twoDaysAgo = now - 2 * 24 * 3600;
    expect(formatSyncTime(twoDaysAgo, now)).toBe(new Date(twoDaysAgo * 1000).toLocaleDateString());
  });
});

describe('missingRemoteExtensions', () => {
  it('excludes locally installed extensions and dedupes by pkgName', () => {
    const remote = [
      { pkgName: 'a', versionName: '1.0', deviceName: 'Tablet' },
      { pkgName: 'a', versionName: '1.1', deviceName: 'Phone 2' },
      { pkgName: 'b', versionName: '2.0', deviceName: 'Tablet' },
      { pkgName: 'c', versionName: '3.0', deviceName: 'Tablet' },
    ];
    const result = missingRemoteExtensions(remote, new Set(['b']));
    expect(result.map((e) => e.pkgName)).toEqual(['a', 'c']);
  });

  it('returns empty for no remote extensions', () => {
    expect(missingRemoteExtensions([], new Set())).toEqual([]);
  });
});
