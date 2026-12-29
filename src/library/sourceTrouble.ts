import type { Manga } from '@db/schema';

const DAY = 86_400;
/** Sites are often down for a day or two. */
const GIVE_IT = 3 * DAY;

export type Trouble = { kind: 'missing' } | { kind: 'failing'; days: number };

/** Why a manga gets no new chapters, or null. `installed` is undefined until extensions are known. */
export function sourceTrouble(
  manga: Pick<Manga, 'sourceId' | 'failingSince' | 'failedAt'>,
  installed: Set<string> | undefined,
): Trouble | null {
  if (installed && !installed.has(manga.sourceId)) return { kind: 'missing' };
  const { failingSince, failedAt } = manga;
  // Up to the last failure, not up to now: a phone that was off for a week proves nothing.
  if (failingSince === null || failedAt === null || failedAt - failingSince < GIVE_IT) return null;
  return { kind: 'failing', days: Math.floor((failedAt - failingSince) / DAY) };
}

export function describeTrouble(trouble: Trouble): string {
  return trouble.kind === 'missing'
    ? 'Its extension is not installed, so new chapters cannot arrive.'
    : `This source has not worked for ${trouble.days} days.`;
}
