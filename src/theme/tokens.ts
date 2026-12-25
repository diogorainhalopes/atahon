/**
 * Black ink, white paper and one purple. Purple marks what is active or can be done. On the
 * screen of one manga, the colour of its cover takes that role (`useCoverTint`).
 */
export const color = {
  /** The canvas. True black, so the app and the page around a panel are the same surface. */
  ink: '#000000',
  /** Raised surfaces, from the closest to the canvas to the furthest. */
  surface: '#131314',
  raised: '#1D1D1F',
  pressed: '#2C2C2F',
  line: '#2C2C2F',

  /** Text, icons and filled controls. */
  paper: '#F6F6F4',
  muted: '#B5B5B2',
  faint: '#929290',
  /** What is active, chosen or the main thing to do. A lighter step of the logo's purple. */
  accent: '#9D8FFF',
  /** Text and icons on a paper, purple or tinted fill. */
  onPaper: '#0A0A0A',

  danger: '#FF7A6B',

  scrim: 'rgba(0, 0, 0, 0.64)',
  /** Behind controls that float on artwork. */
  overlay: 'rgba(0, 0, 0, 0.72)',
  clear: 'rgba(0, 0, 0, 0)',
  /** Keeps the edge of a dark cover visible on the canvas. */
  edge: 'rgba(255, 255, 255, 0.1)',
  ripple: 'rgba(255, 255, 255, 0.12)',
} as const;

export const space = {
  /** Between covers, like the gutter between panels. */
  gutter: 6,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  huge: 48,
} as const;

/** Artwork is cut square. Controls are round. */
export const radius = {
  cover: 3,
  surface: 20,
  sheet: 28,
  full: 999,
} as const;

export const size = {
  touch: 48,
  row: 64,
  topBar: 56,
  tabBar: 68,
  icon: 24,
  iconSmall: 20,
} as const;

/** Height of a cover divided by its width. The same everywhere, so covers can fly between screens. */
export const COVER_RATIO = 1.45;
