import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { color, radius, space, spring } from '@theme';
import { haptic } from '@utils/haptics';
import { Text } from './Text';

export interface SegmentedProps<T extends string> {
  options: readonly { label: string; value: T }[];
  value: T;
  onChange: (value: T) => void;
  /** Names the choice for screen readers. */
  label: string;
}

const PAD = 4;

/** Two to four choices, with a paper pill that slides to the chosen one. */
export function Segmented<T extends string>({ options, value, onChange, label }: SegmentedProps<T>) {
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const step = (width - PAD * 2) / options.length;
  const x = useSharedValue(0);

  // The first measurement places the pill; only later changes slide it.
  const placed = useRef(false);

  useEffect(() => {
    if (step <= 0) return;
    x.value = placed.current ? withSpring(index * step, spring.slide) : index * step;
    placed.current = true;
  }, [index, step, x]);

  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View
      style={styles.track}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 && <Animated.View style={[styles.pill, { width: step }, pill]} />}
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              if (active) return;
              haptic('tick');
              onChange(option.value);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            accessibilityLabel={option.label}
            style={styles.option}
          >
            <Text variant="label" tone={active ? 'onPaper' : 'muted'} numberOfLines={1} maxFontSizeMultiplier={1.2}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    minHeight: 48,
    padding: PAD,
    borderRadius: radius.full,
    backgroundColor: color.raised,
  },
  pill: {
    position: 'absolute',
    top: PAD,
    bottom: PAD,
    left: PAD,
    borderRadius: radius.full,
    backgroundColor: color.accent,
  },
  option: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xs },
});
