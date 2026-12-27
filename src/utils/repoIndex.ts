import type { InstalledExtensionInfo } from 'extension-bridge';
import type { ExtensionInfo, ExtensionIndexEntry, SourceInfo } from '@/types/extensions';

/** An extension offered by a repository, whichever index format it came from. */
export type AvailableExtension = Omit<ExtensionInfo, 'installed' | 'hasUpdate' | 'repoUrl' | 'signer' | 'trusted'>;

export interface RepoIndex {
  /** Name published by the repository. Only the current format has one. */
  name?: string;
  extensions: AvailableExtension[];
}

/** Entry in the current `index.json` format. */
interface CurrentIndexEntry {
  name: string;
  packageName: string;
  resources: { apkUrl: string; iconUrl?: string };
  versionCode: string | number;
  versionName: string;
  contentWarning?: string;
  sources?: { id: string | number; name: string; language: string }[];
}

const INDEX_FILE = /\/index(\.min)?\.json$/;

/**
 * Turn what the user typed into the address of a JSON index. Accepts a direct
 * link to an index, the folder that holds it, or Keiyoushi's `index.pb` link.
 * Throws an `Error` with a message meant for the user.
 */
export function normalizeRepoUrl(input: string): string {
  const text = input.trim();
  if (!/^https:\/\//i.test(text)) {
    throw new Error('Repository URL must start with https://');
  }
  // React Native's URL class is incomplete, so stick to string handling.
  const url = text.replace(/[?#].*$/, '').replace(/\/+$/, '');
  if (!/^https:\/\/[^/\s]+\/[^\s]+$/i.test(url)) {
    throw new Error('This is not a valid repository URL');
  }
  if (INDEX_FILE.test(url)) return url;
  if (url.endsWith('/index.pb')) return url.replace(/\.pb$/, '.json');
  return `${url}/index.json`;
}

/** The folder of an index. Two URLs with the same folder are the same repository. */
export function repoFolder(url: string): string {
  return url.replace(INDEX_FILE, '');
}

/** Readable name for repositories that do not publish one. */
export function repoNameFromUrl(url: string): string {
  const [host, ...path] = repoFolder(url).replace(/^https?:\/\//i, '').split('/').filter(Boolean);
  if (/^(raw\.githubusercontent|github)\.com$/i.test(host) && path.length >= 2) {
    return `${path[0]}/${path[1]}`;
  }
  return path[path.length - 1] ?? host;
}

/** An Android package name. The app names a file after it. */
const PACKAGE_NAME = /^[a-z]\w*(\.[a-z]\w*)+$/i;

const isHttps = (url: unknown): url is string =>
  typeof url === 'string' && /^https:\/\//i.test(url);

function toSource(id: string | number, name: string, lang: string): SourceInfo {
  return { id: String(id), name, lang, supportsLatest: false, isNsfw: false, versionId: 0 };
}

function parseCurrentEntry(entry: CurrentIndexEntry): AvailableExtension {
  const sources = (entry.sources ?? []).map((s) => toSource(s.id, s.name, s.language));
  const languages = new Set(sources.map((s) => s.lang));
  return {
    pkgName: entry.packageName,
    name: entry.name,
    versionName: entry.versionName,
    versionCode: Number(entry.versionCode),
    lang: languages.size === 1 ? sources[0].lang : 'all',
    // "Mixed" sources can show adult content too, so they carry the 18+ badge.
    isNsfw: entry.contentWarning != null && entry.contentWarning !== 'CONTENT_WARNING_SAFE',
    sources,
    apkUrl: entry.resources.apkUrl,
    iconUrl: isHttps(entry.resources.iconUrl) ? entry.resources.iconUrl : undefined,
  };
}

function parseLegacyEntry(entry: ExtensionIndexEntry, folder: string): AvailableExtension {
  return {
    pkgName: entry.pkg,
    name: entry.name,
    versionName: entry.version,
    versionCode: Number(entry.code),
    lang: entry.lang,
    isNsfw: entry.nsfw === 1,
    sources: (entry.sources ?? []).map((s) => toSource(s.id, s.name, s.lang)),
    apkUrl: `${folder}/apk/${entry.apk}`,
    iconUrl: `${folder}/icon/${entry.pkg}.png`,
  };
}

/** Read either index format. Skips malformed entries, and throws if the file is not an index. */
export function parseRepoIndex(data: unknown, url: string): RepoIndex {
  const collect = <T>(entries: T[], parse: (entry: T) => AvailableExtension) =>
    entries.flatMap((entry) => {
      try {
        const ext = parse(entry);
        const valid = PACKAGE_NAME.test(ext.pkgName) && ext.name && Number.isFinite(ext.versionCode) && isHttps(ext.apkUrl);
        return valid ? [ext] : [];
      } catch {
        return [];
      }
    });

  if (Array.isArray(data)) {
    const folder = repoFolder(url);
    return { extensions: collect(data as ExtensionIndexEntry[], (e) => parseLegacyEntry(e, folder)) };
  }
  const index = data as { name?: unknown; signingKey?: unknown; extensionList?: { extensions?: unknown } } | null;
  const entries = index?.extensionList?.extensions;
  if (!Array.isArray(entries)) throw new Error('This address is not an extension repository');
  // A key that is not text is passed on as text: it matches nothing, so installing is refused.
  const signingKey = index?.signingKey == null ? undefined : String(index.signingKey);
  return {
    name: typeof index?.name === 'string' && index.name ? index.name : undefined,
    extensions: collect(entries as CurrentIndexEntry[], (e) => ({ ...parseCurrentEntry(e), signingKey })),
  };
}

/**
 * Download and read a repository index. If the file is gone, try the other
 * format in the same folder: repositories saved before Keiyoushi replaced
 * `index.min.json` with `index.json` keep working that way.
 */
export async function fetchRepoIndex(repoUrl: string): Promise<RepoIndex> {
  const url = normalizeRepoUrl(repoUrl);
  const other = url.endsWith('.min.json')
    ? `${repoFolder(url)}/index.json`
    : `${repoFolder(url)}/index.min.json`;

  let used = url;
  let res = await fetch(url);
  if (res.status === 404) {
    used = other;
    res = await fetch(other);
  }
  if (!res.ok) throw new Error(`The repository could not be loaded (error ${res.status})`);

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new Error('This address is not an extension repository');
  }
  return parseRepoIndex(data, used);
}

/**
 * Combine installed extensions with what the loaded repositories offer.
 * The first repository wins when several offer the same extension. Installed
 * extensions are always listed, even if no repository offers them.
 */
export function mergeExtensions(
  installed: InstalledExtensionInfo[],
  repos: { url: string; enabled: boolean; extensions: AvailableExtension[] }[],
): ExtensionInfo[] {
  const installedByPkg = new Map(installed.map((ext) => [ext.pkgName, ext]));
  const merged = new Map<string, ExtensionInfo>();

  for (const repo of repos) {
    for (const ext of repo.extensions) {
      if (merged.has(ext.pkgName)) continue;
      const current = installedByPkg.get(ext.pkgName);
      // Disabled repositories only add details to what is already installed.
      if (!repo.enabled && !current) continue;
      merged.set(ext.pkgName, {
        ...ext,
        installed: !!current,
        hasUpdate: !!current && ext.versionCode > current.versionCode,
        repoUrl: repo.url,
        signer: current?.signer,
        trusted: current?.trusted,
      });
    }
  }
  for (const ext of installed) {
    if (!merged.has(ext.pkgName)) {
      merged.set(ext.pkgName, { ...ext, installed: true, hasUpdate: false, repoUrl: '', apkUrl: '' });
    }
  }
  return [...merged.values()];
}
