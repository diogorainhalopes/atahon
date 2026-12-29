import { plainTitle } from '@utils/titleMatch';

export interface Numbered {
  name: string;
  chapterNumber: number | null;
  scanlator?: string | null;
}

/** Numbers that one group used twice: they start again every season, so they do not say which chapter it is. */
function reusedNumbers(chapters: Numbered[]): Set<number> {
  const seen = new Set<string>();
  const reused = new Set<number>();
  for (const { chapterNumber, scanlator } of chapters) {
    if (chapterNumber === null) continue;
    const key = `${chapterNumber} ${scanlator ?? ''}`;
    if (seen.has(key)) reused.add(chapterNumber);
    seen.add(key);
  }
  return reused;
}

/**
 * For each chapter of `from`, the same chapter in `to`; several when more than one group made it.
 * Goes by number, and by name where the number is missing or used twice. A chapter that cannot be
 * told apart is left out: showing a read chapter as unread is a smaller mistake than the reverse.
 */
export function matchChapters<A extends Numbered, B extends Numbered>(from: A[], to: B[]): Map<A, B[]> {
  const unsure = new Set([...reusedNumbers(from), ...reusedNumbers(to)]);
  const keyOf = ({ name, chapterNumber }: Numbered) => {
    if (chapterNumber !== null && !unsure.has(chapterNumber)) return `number ${chapterNumber}`;
    const plain = plainTitle(name);
    return plain ? `name ${plain}` : null;
  };

  const byKey = new Map<string, B[]>();
  for (const chapter of to) {
    const key = keyOf(chapter);
    if (key) byKey.set(key, [...(byKey.get(key) ?? []), chapter]);
  }
  const matches = new Map<A, B[]>();
  for (const chapter of from) {
    const key = keyOf(chapter);
    const same = key && byKey.get(key);
    if (same) matches.set(chapter, same);
  }
  return matches;
}

export interface Comparison<A> {
  /** Read chapters that the other source has too. */
  kept: A[];
  /** Read chapters that it does not have, or that cannot be told apart. */
  lost: A[];
  /** Newest chapter number there. */
  latest: number | null;
  /** Chapters it has past the newest one here, or a negative number when it is behind. */
  ahead: number;
}

function newest(chapters: Numbered[]): number | null {
  return chapters.reduce<number | null>((max, { chapterNumber: n }) => (n !== null && (max === null || n > max) ? n : max), null);
}

function countAfter(chapters: Numbered[], number: number): number {
  return new Set(chapters.flatMap(({ chapterNumber: n }) => (n !== null && n > number ? [n] : []))).size;
}

/** What moving from one list of chapters to the other would mean for the reader. */
export function compareChapters<A extends Numbered & { read: boolean }>(from: A[], to: Numbered[]): Comparison<A> {
  const matches = matchChapters(from, to);
  const read = from.filter((chapter) => chapter.read);
  const here = newest(from);
  const latest = newest(to);
  const ahead = here === null || latest === null ? 0 : latest > here ? countAfter(to, here) : -countAfter(from, latest);
  return {
    kept: read.filter((chapter) => matches.has(chapter)),
    lost: read.filter((chapter) => !matches.has(chapter)),
    latest,
    ahead: ahead || 0,
  };
}
