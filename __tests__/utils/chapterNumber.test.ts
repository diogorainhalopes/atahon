import { chapterNumber } from '@utils/chapterNumber';

it.each<[string, number | null, string?]>([
  ['Chapter 12', 12],
  ['Chapter 12.5', 12.5],
  ['Ch.0', 0],
  ['Vol.1 Ch.4: Misrepresentation', 4],
  ['Vol.1Ch.4', 4],
  ['Volume 3 Chapter 21 - The 7 Swords', 21],
  ['Season 2 Episode 8', 8],
  ['Chapter 10-5', 10.5],
  ['Chapter 10,5', 10.5],
  ['Chapter 12 - 3 things', 12],
  ['Chapter 4a', 4.1],
  ['Chapter 4.b', 4.2],
  ['Chapter 4v2', 4],
  ['Chapter 4 Extra', 4.99],
  ['Chapter 4 omake', 4.98],
  ['Bleach 567: Down With Snowwhite', 567],
  ['20th Century Boys 33', 33, '20th Century Boys'],
  ['Chapter 7', 7, '7'],
  ['Vol.4 Extra', null],
  ['Oneshot', null],
  ['Prologue', null],
])('%s is %s', (name, expected, title = 'Some Manga') => {
  expect(chapterNumber(-1, name, title)).toBe(expected);
});

it('trusts a number from the source and leaves -2 without one', () => {
  expect(chapterNumber(3, 'Chapter 9', '')).toBe(3);
  expect(chapterNumber(0, 'Chapter 9', '')).toBe(0);
  expect(chapterNumber(-2, 'Chapter 9', '')).toBeNull();
});
