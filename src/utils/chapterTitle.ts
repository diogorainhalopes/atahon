export interface ChapterTitle {
  /** "12" or "12.5". Null when the chapter has no number. */
  number: string | null;
  /** What is left of the name without the volume and number. Null when nothing is. */
  title: string | null;
  volume: string | null;
}

const VOLUME = /^\s*(?:volume|vol|v)\.?\s*(\d+(?:\.\d+)?)[\s,:.\-–—]*/i;
const CHAPTER = /^\s*(?:chapter|chap|ch|episode|ep|#)?[.\s#]*0*(\d+(?:\.\d+)?)(?![\da-z])\s*[:.\-–—]*\s*/i;

/**
 * Splits "Vol.2 Ch.12: Two Umbrellas", so a list can show the number once. A name that is written
 * in some other way is kept whole.
 */
export function chapterTitle(name: string, chapterNumber: number | null): ChapterTitle {
  const number = chapterNumber === null ? null : String(chapterNumber);
  const whole = { number, title: name.trim() || null, volume: null };
  if (number === null) return whole;

  const volume = VOLUME.exec(name);
  const rest = volume ? name.slice(volume[0].length) : name;
  const chapter = CHAPTER.exec(rest);
  if (!chapter || Number(chapter[1]) !== chapterNumber) return whole;
  return { number, title: rest.slice(chapter[0].length).trim() || null, volume: volume?.[1] ?? null };
}

/** "Ch. 12", or the name of a chapter without a number. */
export function shortChapter(name: string, chapterNumber: number | null): string {
  return chapterNumber === null ? name : `Ch. ${chapterNumber}`;
}
