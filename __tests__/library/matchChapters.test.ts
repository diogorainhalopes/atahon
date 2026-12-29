import { compareChapters, matchChapters } from '@/library/matchChapters';

const ch = (chapterNumber: number | null, over: { name?: string; scanlator?: string; read?: boolean } = {}) => ({
  chapterNumber, name: `Chapter ${chapterNumber}`, scanlator: null as string | null, read: false, ...over,
});
const names = (map: Map<{ name: string }, { name: string }[]>) => [...map].map(([a, b]) => [a.name, b.map((c) => c.name)]);

it('matches by number, whatever the names, and finds every version', () => {
  const to = [ch(2, { name: 'Ch. 2: Rain', scanlator: 'A' }), ch(2, { name: 'Ep 2', scanlator: 'B' }), ch(3)];
  expect(names(matchChapters([ch(1), ch(2)], to))).toEqual([['Chapter 2', ['Ch. 2: Rain', 'Ep 2']]]);
});

it('goes by name when there is no number', () => {
  expect(names(matchChapters([ch(null, { name: 'Prologue' }), ch(null, { name: 'Notice' })], [ch(null, { name: 'PROLOGUE!' })]))).toEqual([
    ['Prologue', ['PROLOGUE!']],
  ]);
});

it('does not take a number that starts again each season for the same chapter', () => {
  const from = [ch(1, { name: 'S1 Chapter 1', read: true }), ch(1, { name: 'S2 Chapter 1' }), ch(2, { read: true })];
  const to = [ch(1, { name: 'S1 - Chapter 1' }), ch(1, { name: 'S2 - Chapter 1' }), ch(2)];
  expect(names(matchChapters(from, to))).toEqual([
    ['S1 Chapter 1', ['S1 - Chapter 1']], ['S2 Chapter 1', ['S2 - Chapter 1']], ['Chapter 2', ['Chapter 2']],
  ]);
  expect(compareChapters(from, [ch(1, { name: 'Episode 1' }), ch(2)]).lost.map((c) => c.name)).toEqual(['S1 Chapter 1']);
});

it('says what would be kept and lost, and which source is ahead', () => {
  const from = [ch(3), ch(2, { read: true }), ch(1.5, { read: true }), ch(1, { read: true })];
  const more = compareChapters(from, [ch(1), ch(2), ch(3), ch(4, { scanlator: 'A' }), ch(4, { scanlator: 'B' }), ch(5)]);
  expect(more).toMatchObject({ latest: 5, ahead: 2 });
  expect(more.kept.map((c) => c.chapterNumber)).toEqual([2, 1]);
  expect(more.lost.map((c) => c.chapterNumber)).toEqual([1.5]);
  expect(compareChapters(from, [ch(1), ch(2)]).ahead).toBe(-1);
  expect(compareChapters(from, [])).toMatchObject({ latest: null, ahead: 0, kept: [] });
});
