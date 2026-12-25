import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { color, duration, radius } from '@theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Follows `value` smoothly, because downloads report progress in jumps. */
function useProgress(value: number) {
  const progress = useSharedValue(value);
  useEffect(() => {
    progress.value = withTiming(Math.min(1, Math.max(0, value)), { duration: duration.slow });
  }, [value, progress]);
  return progress;
}

export function ProgressRing({ value, size = 22, tint = color.accent }: { value: number; size?: number; tint?: string }) {
  const progress = useProgress(value);
  const r = (size - 3) / 2;
  const length = 2 * Math.PI * r;
  const props = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.value) }));
  const common = { cx: size / 2, cy: size / 2, r, strokeWidth: 3, fill: 'none' };
  return (
    <Svg width={size} height={size} style={styles.ring}>
      <Circle {...common} stroke={color.pressed} />
      <AnimatedCircle {...common} stroke={tint} strokeLinecap="round" strokeDasharray={length} animatedProps={props} />
    </Svg>
  );
}

export function ProgressBar({ value, tint = color.accent }: { value: number; tint?: string }) {
  const progress = useProgress(value);
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));
  return (
    <View style={styles.bar}>
      <Animated.View style={[styles.fill, { backgroundColor: tint }, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { transform: [{ rotate: '-90deg' }] },
  bar: { height: 3, borderRadius: radius.full, overflow: 'hidden', backgroundColor: color.pressed },
  fill: { ...StyleSheet.absoluteFillObject, transformOrigin: 'left' },
});
