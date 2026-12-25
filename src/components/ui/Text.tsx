import { Text as RNText, type TextProps as RNTextProps } from 'react-native';
import { color, type, type TypeVariant } from '@theme';

export type Tone = 'paper' | 'muted' | 'faint' | 'onPaper' | 'danger';

export interface TextProps extends RNTextProps {
  variant?: TypeVariant;
  tone?: Tone;
}

/** Large text is already readable, so it grows less than body text when the system font grows. */
const MAX_SCALE: Partial<Record<TypeVariant, number>> = { display: 1.25, title: 1.3, heading: 1.4, numeral: 1.3 };

export function Text({ variant = 'body', tone = 'paper', style, ...rest }: TextProps) {
  return (
    <RNText
      maxFontSizeMultiplier={MAX_SCALE[variant] ?? 1.8}
      {...rest}
      style={[type[variant], { color: color[tone] }, style]}
    />
  );
}
