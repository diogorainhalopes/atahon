const LATEST = 'https://api.github.com/repos/diogorainhalopes/atahon/releases/latest';
const DOWNLOADS = 'https://github.com/diogorainhalopes/atahon/releases/';

export interface AppUpdate {
  version: string;
  /** The APK for this phone, or the page of the release when there is none to pick. */
  url: string;
}

interface Release {
  tag_name: string;
  html_url: string;
  assets: { name: string; browser_download_url: string }[];
}

/** Local and daily builds. Only a release gets a real version. */
const UNRELEASED = '0.0.1';

function isNewer(version: string, than: string): boolean {
  const [a, b] = [version, than].map((v) => v.split('.').map(Number));
  const i = a.findIndex((part, index) => part !== b[index]);
  return i !== -1 && a[i] > b[i];
}

/** `cpuTypes` lists what the phone can run, best first. */
export function pickUpdate(release: Release, current: string, cpuTypes: string[]): AppUpdate | null {
  const version = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1];
  if (!version || current === UNRELEASED || !isNewer(version, current)) return null;

  const apks = release.assets.filter((a) => a.name.endsWith('.apk'));
  const apk =
    [...cpuTypes, 'universal'].map((cpu) => apks.find((a) => a.name.endsWith(`-${cpu}.apk`))).find(Boolean) ??
    // Before 0.7.0 a release had one APK for every phone.
    (apks.length === 1 ? apks[0] : undefined);
  const url = apk?.browser_download_url ?? release.html_url;
  return url.startsWith(DOWNLOADS) ? { version, url } : null;
}

/** Null when this is the newest version. Throws when GitHub cannot be reached. */
export async function findAppUpdate(current: string, cpuTypes: string[]): Promise<AppUpdate | null> {
  if (current === UNRELEASED) return null;
  const response = await fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' } });
  if (!response.ok) throw new Error(`GitHub answered with ${response.status}`);
  return pickUpdate((await response.json()) as Release, current, cpuTypes);
}
