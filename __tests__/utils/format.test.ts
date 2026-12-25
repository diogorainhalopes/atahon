import { formatSize, groupByDay, plural } from '@utils/format';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime() / 1000;

describe('format', () => {
  it('writes sizes and counts', () => {
    expect(formatSize(0)).toBe('0 B');
    expect(formatSize(1536)).toBe('1.5 KB');
    expect(plural(1, 'chapter')).toBe('1 chapter');
    expect(plural(2, 'chapter')).toBe('2 chapters');
  });

  it('groups entries by local day and keeps their order', () => {
    const now = at(2026, 6, 10);
    const entries = [at(2026, 6, 10, 9), at(2026, 6, 10, 1), at(2026, 6, 9, 23), at(2026, 6, 1)];
    const days = groupByDay(entries, (e) => e, now);
    expect(days.map((d) => d.data.length)).toEqual([2, 1, 1]);
    expect(days[0].title).toBe('Today');
    expect(days[1].title).toBe('Yesterday');
    expect(days[0].data).toEqual(entries.slice(0, 2));
  });
});
