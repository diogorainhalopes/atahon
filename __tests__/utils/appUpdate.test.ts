import { pickUpdate } from '../../src/utils/appUpdate';

const PAGE = 'https://github.com/diogorainhalopes/atahon/releases/tag/v0.10.0';
const FILES = 'https://github.com/diogorainhalopes/atahon/releases/download/v0.10.0/';
const release = (...names: string[]) => ({
  tag_name: 'v0.10.0',
  html_url: PAGE,
  assets: names.map((name) => ({ name, browser_download_url: FILES + name })),
});
const all = release(
  'Atahon-0.10.0-arm64-v8a.apk', 'Atahon-0.10.0-armeabi-v7a.apk', 'Atahon-0.10.0-universal.apk', 'Atahon-0.10.0-x86_64.apk', 'SHA256SUMS.txt',
);

it.each(['0.9.9', '0.9.10', '0.0.9'])('offers 0.10.0 to %s', (current) =>
  expect(pickUpdate(all, current, ['arm64-v8a'])?.version).toBe('0.10.0'),
);

it.each(['0.10.0', '0.10.1', '1.0.0', '0.0.1', ''])('offers nothing to %j', (current) =>
  expect(pickUpdate(all, current, ['arm64-v8a'])).toBeNull(),
);

it('ignores a release without a normal version', () =>
  expect(pickUpdate({ ...all, tag_name: 'v1.0.0-beta' }, '0.9.0', [])).toBeNull());

it.each([
  [['arm64-v8a', 'armeabi-v7a'], 'Atahon-0.10.0-arm64-v8a.apk'],
  [['armeabi-v7a'], 'Atahon-0.10.0-armeabi-v7a.apk'],
  [['x86'], 'Atahon-0.10.0-universal.apk'],
])('picks the file for %j', (cpuTypes, file) =>
  expect(pickUpdate(all, '0.9.0', cpuTypes)?.url).toBe(FILES + file),
);

it('takes the only file of an old release, and the page when there is none', () => {
  expect(pickUpdate(release('Atahon-0.10.0.apk'), '0.9.0', ['x86_64'])?.url).toBe(`${FILES}Atahon-0.10.0.apk`);
  expect(pickUpdate(release(), '0.9.0', ['x86_64'])?.url).toBe(PAGE);
});

it('never opens an address outside the project', () => {
  const asset = { name: 'Atahon-0.10.0-arm64-v8a.apk', browser_download_url: 'https://example.org/a.apk' };
  expect(pickUpdate({ ...all, assets: [asset] }, '0.9.0', ['arm64-v8a'])).toBeNull();
});
