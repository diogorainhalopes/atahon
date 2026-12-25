/**
 * Finds the colour of a cover from its blurhash (https://blurha.sh), which expo-image can make
 * natively. The hash holds the image as a few waves, so sampling it is enough and costs nothing.
 */

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';
const SAMPLES = 12;
/** Below this a cover is black and white, and gets no tint. */
const MIN_CHROMA = 0.025;

type Rgb = [number, number, number];

function decode83(text: string): number {
  let value = 0;
  for (const char of text) value = value * 83 + DIGITS.indexOf(char);
  return value;
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const signedSquare = (v: number) => Math.sign(v) * v * v;

function readWaves(hash: string): { nx: number; ny: number; waves: Rgb[] } {
  const flag = decode83(hash[0]);
  const nx = (flag % 9) + 1;
  const ny = Math.floor(flag / 9) + 1;
  const max = (decode83(hash[1]) + 1) / 166;
  const average = decode83(hash.slice(2, 6));
  const waves: Rgb[] = [
    [toLinear((average >> 16) / 255), toLinear(((average >> 8) & 255) / 255), toLinear((average & 255) / 255)],
  ];
  for (let i = 1; i < nx * ny; i++) {
    const v = decode83(hash.slice(4 + i * 2, 6 + i * 2));
    const part = (n: number) => signedSquare((n - 9) / 9) * max;
    waves.push([part(Math.floor(v / 361)), part(Math.floor(v / 19) % 19), part(v % 19)]);
  }
  return { nx, ny, waves };
}

/** Linear RGB to OKLab, where equal distances look equally different. */
function toOklab([r, g, b]: Rgb): Rgb {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function toHex(lightness: number, chroma: number, hue: number): string {
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return `#${rgb
    .map((v) => Math.round(255 * toSrgb(Math.min(1, Math.max(0, v)))).toString(16).padStart(2, '0'))
    .join('')}`;
}

/**
 * The strongest colour of a cover, at a fixed lightness so black text on it is always readable.
 * Null for a cover without colour.
 */
export function tintFromBlurhash(hash: string): string | null {
  const { nx, ny, waves } = readWaves(hash);
  const colours: { a: number; b: number; chroma: number }[] = [];
  for (let y = 0; y < SAMPLES; y++) {
    for (let x = 0; x < SAMPLES; x++) {
      const sum: Rgb = [0, 0, 0];
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const basis =
            Math.cos((Math.PI * i * (x + 0.5)) / SAMPLES) * Math.cos((Math.PI * j * (y + 0.5)) / SAMPLES);
          const wave = waves[j * nx + i];
          for (let c = 0; c < 3; c++) sum[c] += wave[c] * basis;
        }
      }
      const [, a, b] = toOklab(sum.map((v) => Math.min(1, Math.max(0, v))) as Rgb);
      colours.push({ a, b, chroma: Math.hypot(a, b) });
    }
  }

  // The most colourful part of the cover, not its average, which is nearly always brown.
  const strongest = colours.sort((p, q) => q.chroma - p.chroma).slice(0, colours.length / 6);
  const a = strongest.reduce((sum, c) => sum + c.a, 0) / strongest.length;
  const b = strongest.reduce((sum, c) => sum + c.b, 0) / strongest.length;
  const chroma = Math.hypot(a, b);
  if (chroma < MIN_CHROMA) return null;
  return toHex(0.8, Math.min(0.13, Math.max(0.08, chroma)), Math.atan2(b, a));
}
