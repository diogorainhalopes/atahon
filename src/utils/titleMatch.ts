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
