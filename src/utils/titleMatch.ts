const MARKS = /[\u0300-\u036f]/g;
const APOSTROPHES = /['`\u2018\u2019]/g;
const PUNCTUATION = /[\s!-/:-@[-`{-~\u2000-\u206f\u3000-\u303f]+/g;

/** A title without case, accents and punctuation, which sources write in different ways. */
export function plainTitle(title: string): string {
  return title.normalize('NFKD').replace(MARKS, '').toLowerCase().replace(APOSTROPHES, '').replace(PUNCTUATION, ' ').trim();
}

/** True when every word of the search is somewhere in the title or the names. */
export function matchesSearch(
  manga: { title: string; author: string | null; artist: string | null },
  search: string,
): boolean {
  const text = plainTitle([manga.title, manga.author, manga.artist].filter(Boolean).join(' '));
  const words = plainTitle(search).split(' ').filter(Boolean);
  return words.length > 0 && words.every((word) => text.includes(word));
}

/** The same manga from another source, going by its title. */
export function findTwin<T extends { id: number; title: string }>(manga: { id: number; title: string }, library: T[]): T | undefined {
  const title = plainTitle(manga.title);
  return title ? library.find((other) => other.id !== manga.id && plainTitle(other.title) === title) : undefined;
}

function pairs(title: string): string[] {
  const text = plainTitle(title).replace(/ /g, '');
  return text.length < 2 ? [text] : Array.from({ length: text.length - 1 }, (_, i) => text.slice(i, i + 2));
}

/** How alike two titles are, 0 to 1, by the pairs of letters they share. Works without spaces, as in Japanese. */
export function titleLikeness(a: string, b: string): number {
  const left = pairs(a);
  const right = pairs(b);
  const total = left.length + right.length;
  let shared = 0;
  for (const pair of left) {
    const at = right.indexOf(pair);
    if (at < 0) continue;
    right.splice(at, 1);
    shared++;
  }
  return (2 * shared) / total;
}
