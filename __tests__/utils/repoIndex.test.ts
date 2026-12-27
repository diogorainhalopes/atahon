import {
  fetchRepoIndex,
  mergeExtensions,
  normalizeRepoUrl,
  parseRepoIndex,
  repoNameFromUrl,
} from '../../src/utils/repoIndex';

const FOLDER = 'https://raw.githubusercontent.com/keiyoushi/extensions/repo';

const legacyIndex = [
  {
    name: 'Tachiyomi: Example',
    pkg: 'eu.kanade.tachiyomi.extension.en.example',
    apk: 'tachiyomi-en.example-v1.4.3.apk',
    lang: 'en',
    code: 3,
    version: '1.4.3',
    nsfw: 1,
    sources: [{ id: '2499283573021220255', lang: 'en', name: 'Example', baseUrl: 'https://example.org' }],
  },
];

const entry = (pkg: string, changes: object = {}) => ({
  name: pkg,
  packageName: `eu.kanade.tachiyomi.extension.${pkg}`,
  resources: { apkUrl: `https://example.org/${pkg}.apk`, iconUrl: `https://example.org/${pkg}.png` },
  extensionLib: '1.6',
  versionCode: '106028',
  versionName: '1.6.28',
  contentWarning: 'CONTENT_WARNING_SAFE',
  sources: [{ id: '2131019126180322627', name: pkg, language: 'en', homeUrl: 'https://example.org' }],
  ...changes,
});
const currentIndex = (...extensions: unknown[]) => ({ name: 'Keiyoushi', signingKey: 'aa11', extensionList: { extensions } });

const installed = (pkg: string, versionCode: number) => ({
  pkgName: `eu.kanade.tachiyomi.extension.${pkg}`,
  name: pkg,
  versionName: '1',
  versionCode,
  lang: 'en',
  isNsfw: false,
  sources: [],
  signer: 'aa',
  trusted: true,
});

describe('normalizeRepoUrl', () => {
  it.each([
    [`${FOLDER}/index.min.json`, `${FOLDER}/index.min.json`],
    [`  ${FOLDER}/index.json?x=1 `, `${FOLDER}/index.json`],
    [`${FOLDER}/`, `${FOLDER}/index.json`],
    ['https://github.com/keiyoushi/extensions/raw/repo/index.pb', 'https://github.com/keiyoushi/extensions/raw/repo/index.json'],
  ])('%s', (input, expected) => expect(normalizeRepoUrl(input)).toBe(expected));

  it.each(['http://example.org/index.json', 'ftp://x/y', 'example.org/repo', 'https://', ''])(
    'rejects "%s"',
    (input) => expect(() => normalizeRepoUrl(input)).toThrow(),
  );
});

it('names repositories after their GitHub project or folder', () => {
  expect(repoNameFromUrl(`${FOLDER}/index.json`)).toBe('keiyoushi/extensions');
  expect(repoNameFromUrl('https://example.org/manga/index.min.json')).toBe('manga');
});

describe('parseRepoIndex', () => {
  it('reads the old format', () => {
    const { name, extensions } = parseRepoIndex(legacyIndex, `${FOLDER}/index.min.json`);
    expect(name).toBeUndefined();
    expect(extensions[0]).toMatchObject({
      versionCode: 3,
      isNsfw: true,
      apkUrl: `${FOLDER}/apk/tachiyomi-en.example-v1.4.3.apk`,
      iconUrl: `${FOLDER}/icon/eu.kanade.tachiyomi.extension.en.example.png`,
      sources: [{ id: '2499283573021220255', lang: 'en' }],
    });
  });

  it('reads the current format', () => {
    const several = entry('all.b', {
      contentWarning: 'CONTENT_WARNING_MIXED',
      sources: ['en', 'es'].map((language, i) => ({ id: String(i), name: 'B', language })),
    });
    const { name, extensions } = parseRepoIndex(currentIndex(entry('en.a'), several), FOLDER);
    expect(name).toBe('Keiyoushi');
    expect(extensions[0]).toMatchObject({
      versionCode: 106028,
      lang: 'en',
      isNsfw: false,
      signingKey: 'aa11',
      apkUrl: 'https://example.org/en.a.apk',
      sources: [{ id: '2131019126180322627' }],
    });
    expect(extensions[1]).toMatchObject({ lang: 'all', isNsfw: true });
  });

  it('skips broken entries and insecure downloads', () => {
    const insecure = entry('en.bad', { resources: { apkUrl: 'http://example.org/bad.apk' } });
    const { extensions } = parseRepoIndex(currentIndex(insecure, {}, null, entry('en.good')), FOLDER);
    expect(extensions.map((e) => e.name)).toEqual(['en.good']);
  });

  it.each(['../../databases/atahon', 'a/b.c', 'single', 'en..a', 'en.a\n', ''])('skips the package name %j', (packageName) => {
    const { extensions } = parseRepoIndex(currentIndex(entry('en.bad', { packageName })), FOLDER);
    expect(extensions).toEqual([]);
  });

  it.each([null, {}, 'text', { extensionList: {} }])('rejects other JSON', (data) =>
    expect(() => parseRepoIndex(data, FOLDER)).toThrow('not an extension repository'),
  );
});

describe('fetchRepoIndex', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });
  const serve = (files: Record<string, unknown>) => {
    const fetchMock = jest.fn(async (url: string) => ({
      ok: url in files,
      status: url in files ? 200 : 404,
      json: async () => files[url],
    }));
    global.fetch = fetchMock as unknown as typeof fetch;
    return fetchMock;
  };

  it('finds the new index for a repository saved with the old address', async () => {
    serve({ [`${FOLDER}/index.json`]: currentIndex(entry('en.a')) });
    const { extensions } = await fetchRepoIndex(`${FOLDER}/index.min.json`);
    expect(extensions).toHaveLength(1);
  });

  it('finds the old index when only a folder was given', async () => {
    serve({ [`${FOLDER}/index.min.json`]: legacyIndex });
    const { extensions } = await fetchRepoIndex(FOLDER);
    expect(extensions[0].apkUrl).toBe(`${FOLDER}/apk/tachiyomi-en.example-v1.4.3.apk`);
  });

  it('fails when neither exists', async () => {
    const fetchMock = serve({});
    await expect(fetchRepoIndex(FOLDER)).rejects.toThrow('error 404');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('mergeExtensions', () => {
  const { extensions } = parseRepoIndex(currentIndex(entry('en.a'), entry('en.b')), FOLDER);
  const repo = { url: FOLDER, enabled: true, extensions };
  const byName = (list: ReturnType<typeof mergeExtensions>) => new Map(list.map((e) => [e.name, e]));

  it('marks installed extensions and updates', () => {
    const list = byName(mergeExtensions([installed('en.a', 28), installed('en.b', 106028)], [repo]));
    expect(list.get('en.a')).toMatchObject({ installed: true, hasUpdate: true });
    expect(list.get('en.b')).toMatchObject({ installed: true, hasUpdate: false });
  });

  it('says when an installed extension is not trusted', () => {
    const off = { ...installed('en.a', 1), trusted: false };
    expect(mergeExtensions([off], [repo])[0]).toMatchObject({ trusted: false, signer: 'aa', signingKey: 'aa11' });
  });

  it('keeps installed extensions that no repository offers', () => {
    expect(mergeExtensions([installed('en.gone', 1)], [])).toMatchObject([
      { name: 'en.gone', installed: true, hasUpdate: false },
    ]);
  });

  it('only uses disabled repositories for installed extensions', () => {
    const list = mergeExtensions([installed('en.a', 1)], [{ ...repo, enabled: false }]);
    expect(list.map((e) => e.name)).toEqual(['en.a']);
  });

  it('lets the first repository win', () => {
    const list = mergeExtensions([], [repo, { ...repo, url: 'https://example.org/other' }]);
    expect(list).toHaveLength(2);
    expect(list.every((e) => e.repoUrl === FOLDER)).toBe(true);
  });
});
