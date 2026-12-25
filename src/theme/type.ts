import type { TextStyle } from 'react-native';

const text = { regular: 'SofiaSans_400Regular', medium: 'SofiaSans_500Medium', bold: 'SofiaSans_700Bold' };
const tall = { bold: 'SofiaSansExtraCondensed_700Bold', heavy: 'SofiaSansExtraCondensed_800ExtraBold' };

/**
 * One family in two widths. The extra condensed cut carries titles and numbers, because manga
 * titles are long and chapter numbers are what people scan for. Everything else is Sofia Sans.
 */
export const type = {
  display: { fontFamily: tall.heavy, fontSize: 46, lineHeight: 48, letterSpacing: -0.2 },
  title: { fontFamily: tall.heavy, fontSize: 36, lineHeight: 36, letterSpacing: -0.1 },
  heading: { fontFamily: tall.bold, fontSize: 26, lineHeight: 28 },
  numeral: { fontFamily: tall.bold, fontSize: 28, lineHeight: 30, fontVariant: ['tabular-nums'] },
  body: { fontFamily: text.regular, fontSize: 16, lineHeight: 23 },
  strong: { fontFamily: text.bold, fontSize: 16, lineHeight: 21 },
  label: { fontFamily: text.bold, fontSize: 15, lineHeight: 20 },
  caption: { fontFamily: text.medium, fontSize: 14, lineHeight: 18 },
  small: { fontFamily: text.medium, fontSize: 12.5, lineHeight: 16 },
} as const satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;
