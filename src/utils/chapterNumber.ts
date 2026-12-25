// Follows Mihon's ChapterRecognition (Apache-2.0), so sources behave as their authors expect.

const NUMBER = String.raw`(\d+)(\.\d+)?(\.?[a-z]+)?`;
const AFTER_LABEL = new RegExp(String.raw`(?:^|[^a-z])(?:chapter|chap|ch|episode|ep)[\s.:#]*${NUMBER}`);
const ANY_NUMBER = new RegExp(NUMBER);
const VOLUME_OR_SEASON = /\b(?:v|ver|vol|version|volume|season|s)[^a-z]?\d+/g;

/**
 * The number of a chapter, or null when it has none. Sources send -1 to have it read from the
 * name, and -2 for a chapter without a number.
 */
export function chapterNumber(fromSource: number, name: string, mangaTitle: string): number | null {
  if (fromSource >= 0) return fromSource;
  if (fromSource === -2) return null;

  const clean = name
    .toLowerCase()
    .replace(/,/g, '.')
    .replace(/(\d)-(?=\d)/g, '$1.')
    .replace(/\s+(?=extra|special|omake)/g, '');
  const labelled = AFTER_LABEL.exec(clean);
  if (labelled) return toNumber(labelled);

  // Titles and volumes often hold numbers of their own.
  const rest = clean.replace(mangaTitle.toLowerCase(), '').replace(VOLUME_OR_SEASON, '');
  const match = ANY_NUMBER.exec(rest);
  return match && toNumber(match);
}

function toNumber([, whole, decimal, suffix]: RegExpExecArray): number {
  return Number(whole + (decimal ?? suffixDecimal(suffix)));
}

/** "12a" is 12.1 and "12 extra" is 12.99, so they sort after chapter 12. */
function suffixDecimal(suffix = ''): string {
  if (suffix.includes('extra')) return '.99';
  if (suffix.includes('omake')) return '.98';
  if (suffix.includes('special')) return '.97';
  const letter = suffix.replace('.', '');
  return /^[a-i]$/.test(letter) ? `.${letter.charCodeAt(0) - 96}` : '';
}
