import type { TextStyle } from 'react-native';

const regular = 'Geologica_400Regular';
const medium = 'Geologica_500Medium';
const bold = 'Geologica_600SemiBold';

/**
 * Geologica for everything. Its letters are wide, so titles stay small enough for long manga names,
 * and weight does more of the work than size.
 */
export const type = {
  display: { fontFamily: bold, fontSize: 32, lineHeight: 39, letterSpacing: -0.6 },
  title: { fontFamily: bold, fontSize: 25, lineHeight: 31, letterSpacing: -0.4 },
  heading: { fontFamily: bold, fontSize: 19, lineHeight: 25, letterSpacing: -0.2 },
  numeral: { fontFamily: bold, fontSize: 19, lineHeight: 25, fontVariant: ['tabular-nums'] },
  body: { fontFamily: regular, fontSize: 15, lineHeight: 22 },
  strong: { fontFamily: bold, fontSize: 15, lineHeight: 20 },
  label: { fontFamily: bold, fontSize: 14, lineHeight: 19 },
  caption: { fontFamily: medium, fontSize: 13, lineHeight: 18 },
  small: { fontFamily: medium, fontSize: 12, lineHeight: 16 },
} as const satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;
