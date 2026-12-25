import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, type Icon } from 'phosphor-react-native';
import { color, duration, ease, size, space } from '@theme';
import { Button, IconButton, Text } from '@ui';

/** Takes the place of the header while items are selected. */
export function SelectionHeader({ count, onClose, onSelectAll }: { count: number; onClose: () => void; onSelectAll: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Animated.View entering={FadeIn.duration(duration.fast)} style={[styles.header, { paddingTop: insets.top + space.sm }]}>
      <IconButton icon={X} label="Cancel selection" onPress={onClose} />
      <Text variant="heading" accessibilityLiveRegion="polite" style={styles.count}>
        {count} selected
      </Text>
      <Button label="Select all" kind="plain" compact onPress={onSelectAll} />
    </Animated.View>
  );
}

export interface SelectionAction {
  icon: Icon;
  label: string;
  onPress: () => void;
  danger?: boolean;
}

/** Slides up from where the tab bar was. */
export function SelectionActions({ visible, disabled = false, actions }: { visible: boolean; disabled?: boolean; actions: SelectionAction[] }) {
  const insets = useSafeAreaInsets();
  const height = size.tabBar + insets.bottom;
  const shown = useSharedValue(0);

  useEffect(() => {
    shown.value = withTiming(visible ? 1 : 0, {
      duration: visible ? duration.slow : duration.fast,
      easing: visible ? ease.out : ease.in,
    });
  }, [visible, shown]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - shown.value) * height }] }));

  return (
    <Animated.View
      style={[styles.bar, { height, paddingBottom: insets.bottom }, style]}
      pointerEvents={visible ? 'auto' : 'none'}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    >
      {actions.map(({ icon: IconGlyph, label, onPress, danger }) => (
        <Pressable
          key={label}
          onPress={onPress}
          disabled={disabled}
          android_ripple={{ color: color.ripple, borderless: true, radius: 60 }}
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          style={[styles.action, disabled && styles.disabled]}
        >
          <View>
            <IconGlyph size={size.icon} color={danger ? color.danger : color.paper} />
          </View>
          <Text variant="caption" tone={danger ? 'danger' : 'paper'} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {label}
          </Text>
        </Pressable>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: space.xs, paddingBottom: space.sm, backgroundColor: color.ink },
  count: { flex: 1, paddingHorizontal: space.sm, fontVariant: ['tabular-nums'] },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    backgroundColor: color.surface,
  },
  action: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  disabled: { opacity: 0.4 },
});
