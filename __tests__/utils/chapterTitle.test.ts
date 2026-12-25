import { chapterTitle, shortChapter } from '@utils/chapterTitle';

describe('chapterTitle', () => {
  it.each([
    ['Vol.2 Ch.12: Two Umbrellas', 12, { number: '12', title: 'Two Umbrellas', volume: '2' }],
    ['Chapter 7', 7, { number: '7', title: null, volume: null }],
    ['Chapter 012.5 - Extra', 12.5, { number: '12.5', title: 'Extra', volume: null }],
    ['#3 The Bridge', 3, { number: '3', title: 'The Bridge', volume: null }],
  ])('splits %s', (name, number, expected) => {
    expect(chapterTitle(name, number)).toEqual(expected);
  });

  it('keeps a name whole when its number is not the one of the chapter', () => {
    expect(chapterTitle('100 Days Later', 4)).toEqual({ number: '4', title: '100 Days Later', volume: null });
    expect(chapterTitle('3rd Anniversary', 3)).toEqual({ number: '3', title: '3rd Anniversary', volume: null });
  });

  it('keeps the name of a chapter without a number', () => {
    expect(chapterTitle('Oneshot', null)).toEqual({ number: null, title: 'Oneshot', volume: null });
    expect(shortChapter('Oneshot', null)).toBe('Oneshot');
    expect(shortChapter('Chapter 7', 7)).toBe('Ch. 7');
  });
});
