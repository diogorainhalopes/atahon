import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Icon } from 'phosphor-react-native';
import { color, duration, radius, size, space } from '@theme';
import { Press } from './Press';
import { Text } from './Text';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  icon?: Icon;
  /** `solid` for the one main action, `soft` for the rest, `danger` for what cannot be undone. */
  kind?: 'solid' | 'soft' | 'plain' | 'danger';
  /** Fill for `solid`, normally the cover's colour. */
  tint?: string;
  loading?: boolean;
  disabled?: boolean;
  compact?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  icon: IconGlyph,
  kind = 'solid',
  tint = color.accent,
  loading = false,
  disabled = false,
  compact = false,
  accessibilityLabel,
  style,
}: ButtonProps) {
  const fill = { solid: tint, soft: color.raised, plain: color.clear, danger: color.danger }[kind];
  const onFill = kind === 'solid' || kind === 'danger' ? color.onPaper : color.paper;

  return (
    <Press
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      hitSlop={compact ? 4 : undefined}
      style={[
        styles.base,
        compact && styles.compact,
        // The cover's colour can arrive after the button.
        { backgroundColor: fill, transitionProperty: 'backgroundColor', transitionDuration: duration.slow },
        disabled && styles.disabled,
        style,
      ]}
    >
      {/* The label keeps its place while loading, so the button does not change width. */}
      <View style={[styles.content, loading && styles.hidden]}>
        {IconGlyph && <IconGlyph size={compact ? 18 : size.iconSmall} color={onFill} weight="fill" />}
        <Text variant="label" style={[styles.label, { color: onFill }]} numberOfLines={1}>
          {label}
        </Text>
      </View>
      {loading && <ActivityIndicator style={StyleSheet.absoluteFill} size="small" color={onFill} />}
    </Press>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: size.touch,
    borderRadius: radius.full,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compact: { minHeight: 40, paddingHorizontal: space.lg },
  content: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  label: { flexShrink: 1 },
  hidden: { opacity: 0 },
  disabled: { opacity: 0.4 },
});
