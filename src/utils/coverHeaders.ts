/**
 * What a cover on another host may get. An allow list, because extensions name their headers freely:
 * a login can be in `X-Api-Key` as well as in `Authorization`.
 */
const FOR_ANY_HOST =
  /^(accept|accept-language|cache-control|dnt|origin|pragma|priority|referer|upgrade-insecure-requests|user-agent|x-requested-with|sec-(ch|fetch|gpc)[a-z-]*)$/i;

/** Host and port of an https address, or null when it has an unusual form. React Native's URL class is incomplete. */
function hostOf(url: string): string | null {
  const authority = /^https:\/\/([^/?#\\]+)/i.exec(url)?.[1];
  const host = authority?.slice(authority.lastIndexOf('@') + 1).toLowerCase().replace(/:443$/, '');
  return host && /^([a-z0-9._-]+|\[[0-9a-f:.]+\])(:\d+)?$/.test(host) ? host : null;
}

/** Android blocks plain http in release builds. */
export const overHttps = (url: string) => url.replace(/^http:/i, 'https:');

/** The headers of a source that a cover at `uri` may be asked for with. Its own host gets all of them. */
export function coverHeaders(
  uri: string,
  source: { baseUrl?: string; headers?: Record<string, string> },
): Record<string, string> | undefined {
  if (!source.headers) return undefined;
  const host = hostOf(uri);
  if (host && host === hostOf(overHttps(source.baseUrl ?? ''))) return source.headers;
  return Object.fromEntries(Object.entries(source.headers).filter(([name]) => FOR_ANY_HOST.test(name)));
}
