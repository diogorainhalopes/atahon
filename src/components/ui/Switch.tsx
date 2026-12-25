import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { interpolate, interpolateColor, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { color, radius, size, space, spring } from '@theme';
import { haptic } from '@utils/haptics';
import { Press } from './Press';
import { Text } from './Text';

const TRAVEL = 20;

/** The moving part of a switch, without a touch target. */
export function SwitchMark({ value }: { value: boolean }) {
  const on = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    on.value = withSpring(value ? 1 : 0, spring.slide);
  }, [value, on]);

  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [color.pressed, color.accent]),
  }));
  const thumb = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [color.muted, color.onPaper]),
    transform: [
      { translateX: on.value * TRAVEL },
      { scale: interpolate(on.value, [0, 1], [0.8, 1]) },
    ],
  }));

  return (
    <Animated.View style={[styles.track, track]}>
      <Animated.View style={[styles.thumb, thumb]} />
    </Animated.View>
  );
}

export interface SwitchRowProps {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  leading?: React.ReactNode;
  flush?: boolean;
}

/** A setting that is on or off. The whole row is the target. */
export function SwitchRow({ label, hint, value, onChange, leading, flush = false }: SwitchRowProps) {
  return (
    <Press
      sink={1}
      onPress={() => {
        haptic('tick');
        onChange(!value);
      }}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      accessibilityHint={hint}
      style={[styles.row, flush && styles.flush]}
    >
      {leading}
      <View style={styles.text}>
        <Text variant="strong">{label}</Text>
        {!!hint && (
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        )}
      </View>
      <SwitchMark value={value} />
    </Press>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: size.row,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  flush: { paddingHorizontal: 0 },
  text: { flex: 1, gap: 2 },
  track: { width: 52, height: 32, borderRadius: radius.full, padding: 4 },
  thumb: { width: 24, height: 24, borderRadius: radius.full },
});
