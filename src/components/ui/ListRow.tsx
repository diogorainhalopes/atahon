import { Pressable, StyleSheet, View, type AccessibilityRole, type StyleProp, type ViewStyle } from 'react-native';
import { CaretRight, type Icon } from 'phosphor-react-native';
import { color, size, space } from '@theme';
import { haptic } from '@utils/haptics';
import { Text } from './Text';

export interface ListRowProps {
  title: string;
  subtitle?: string;
  subtitleLines?: number;
  titleLines?: number;
  icon?: Icon;
  /** Shown instead of `icon`: a cover, an extension's logo, a number. */
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  /** Adds a caret, for rows that open another screen. */
  opens?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  style?: StyleProp<ViewStyle>;
}

export function ListRow({
  title,
  subtitle,
  subtitleLines = 1,
  titleLines = 1,
  icon: IconGlyph,
  leading,
  trailing,
  opens = false,
  dimmed = false,
  selected,
  onPress,
  onLongPress,
  accessibilityLabel,
  accessibilityRole = 'button',
  style,
}: ListRowProps) {
  const body = (
    <>
      {leading ?? (IconGlyph && <IconGlyph size={size.icon} color={color.paper} />)}
      <View style={styles.text}>
        <Text variant="strong" tone={dimmed ? 'faint' : 'paper'} numberOfLines={titleLines}>
          {title}
        </Text>
        {!!subtitle && (
          <Text variant="caption" tone={dimmed ? 'faint' : 'muted'} numberOfLines={subtitleLines}>
            {subtitle}
          </Text>
        )}
      </View>
      {trailing}
      {opens && <CaretRight size={18} color={color.faint} />}
    </>
  );

  if (!onPress && !onLongPress) return <View style={[styles.row, style]}>{body}</View>;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={
        onLongPress &&
        (() => {
          haptic('hold');
          onLongPress();
        })
      }
      android_ripple={{ color: color.ripple }}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
      accessibilityState={{ selected }}
      style={[styles.row, selected && styles.selected, style]}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: size.row,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  text: { flex: 1, gap: 2 },
  selected: { backgroundColor: color.raised },
});
