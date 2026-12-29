import { findTwin, matchesSearch, plainTitle } from '@utils/titleMatch';

it('ignores case, accents and punctuation', () => {
  expect(plainTitle('Frieren: Beyond Journey’s End')).toBe(plainTitle("FRIEREN - Beyond Journey's End!"));
  expect(plainTitle('Pokémon  Adventures')).toBe('pokemon adventures');
  expect(plainTitle('ダンダダン')).not.toBe('');
});

it('finds words in any order, in the title or the names', () => {
  const manga = { title: 'Witch Hat Atelier', author: 'Kamome Shirahama', artist: null };
  expect(matchesSearch(manga, 'atelier wit')).toBe(true);
  expect(matchesSearch(manga, 'shirahama hat')).toBe(true);
  expect(matchesSearch(manga, 'witch cat')).toBe(false);
  expect(matchesSearch(manga, ' - ')).toBe(false);
});

it('finds the same manga from another source, but never itself', () => {
  const library = [{ id: 1, title: 'SPY x FAMILY' }, { id: 2, title: '!!' }];
  expect(findTwin({ id: 3, title: 'Spy×Family' }, library)).toBeUndefined();
  expect(findTwin({ id: 3, title: 'Spy X Family' }, library)?.id).toBe(1);
  expect(findTwin({ id: 1, title: 'SPY x FAMILY' }, library)).toBeUndefined();
  expect(findTwin({ id: 3, title: '??' }, library)).toBeUndefined();
});
