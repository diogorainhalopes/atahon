import { color } from '@theme/tokens';

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

const text = ['paper', 'muted', 'faint', 'danger'] as const;
const backgrounds = ['ink', 'surface', 'raised'] as const;

it.each(text.flatMap((t) => backgrounds.map((b) => [t, b] as const)))('%s is readable on %s', (t, b) => {
  expect(contrast(color[t], color[b])).toBeGreaterThanOrEqual(4.5);
});

it.each(['paper', 'accent', 'danger'] as const)('button text is readable on %s', (fill) => {
  expect(contrast(color.onPaper, color[fill])).toBeGreaterThanOrEqual(4.5);
});
