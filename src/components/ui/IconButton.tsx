import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Icon, IconWeight } from 'phosphor-react-native';
import { color, radius, size } from '@theme';
import { Press } from './Press';

export interface IconButtonProps {
  icon: Icon;
  /** What it does, for screen readers. */
  label: string;
  onPress?: () => void;
  weight?: IconWeight;
  tint?: string;
  /** Adds a dark disc, for buttons that sit on artwork. */
  floating?: boolean;
  /** A dot that says something is active behind this button. */
  dot?: boolean;
  busy?: boolean;
  disabled?: boolean;
  selected?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({
  icon: IconGlyph,
  label,
  onPress,
  weight = 'regular',
  tint = color.paper,
  floating = false,
  dot = false,
  busy = false,
  disabled = false,
  selected,
  style,
}: IconButtonProps) {
  return (
    <Press
      sink={0.88}
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy, selected }}
      style={[styles.base, floating && styles.floating, disabled && styles.disabled, style]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={tint} />
      ) : (
        <IconGlyph size={size.icon} color={tint} weight={weight} />
      )}
      {dot && <View style={styles.dot} />}
    </Press>
  );
}

const styles = StyleSheet.create({
  base: {
    width: size.touch,
    height: size.touch,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  floating: { backgroundColor: color.overlay },
  disabled: { opacity: 0.35 },
  dot: {
    position: 'absolute',
    top: 10,
    right: 9,
    width: 9,
    height: 9,
    borderRadius: radius.full,
    backgroundColor: color.accent,
    borderWidth: 2,
    borderColor: color.ink,
    boxSizing: 'content-box',
  },
});
