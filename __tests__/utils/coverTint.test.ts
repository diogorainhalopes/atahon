import { tintFromBlurhash } from '@utils/coverTint';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('tintFromBlurhash', () => {
  it.each(['LEHV6nWB2yk8pyo0adR*.7kCMdnj', 'LGF5]+Yk^6#M@-5c,1J5@[or[Q6.'])(
    'keeps black text readable on the tint of %s',
    (hash) => {
      const tint = tintFromBlurhash(hash);
      expect(tint).toMatch(/^#[0-9a-f]{6}$/);
      expect((luminance(tint!) + 0.05) / (luminance('#0A0A0A') + 0.05)).toBeGreaterThan(7);
    },
  );

  it('gives a grey cover no tint', () => {
    // One wave: flat #808080.
    expect(tintFromBlurhash('00Eyb[')).toBeNull();
  });
});
