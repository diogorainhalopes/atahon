import { useEffect } from 'react';
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { color, COVER_RATIO, radius, space } from '@theme';

/** Holds the place of what is loading. Everything inside pulses together. */
export function Skeleton({ children, label = 'Loading', style }: { children: React.ReactNode; label?: string; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (!reduced) opacity.value = withRepeat(withTiming(0.45, { duration: 850 }), -1, true);
  }, [reduced, opacity]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View style={[style, pulse]} accessible accessibilityRole="progressbar" accessibilityLabel={label}>
      {children}
    </Animated.View>
  );
}

export function Bone({ width, height, round = false }: { width: DimensionValue; height: number; round?: boolean }) {
  return <View style={{ width, height, borderRadius: round ? radius.full : radius.cover, backgroundColor: color.raised }} />;
}

export function CoverGridSkeleton({ columns, width }: { columns: number; width: number }) {
  return (
    <Skeleton style={styles.grid}>
      {Array.from({ length: columns * 4 }, (_, i) => (
        <View key={i} style={[styles.cell, { width }]}>
          <Bone width={width} height={width * COVER_RATIO} />
          <Bone width={width * 0.8} height={12} />
        </View>
      ))}
    </Skeleton>
  );
}

export function RowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <Skeleton>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.row}>
          <Bone width={44} height={44} />
          <View style={styles.lines}>
            <Bone width="60%" height={14} />
            <Bone width="35%" height={11} />
          </View>
        </View>
      ))}
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.gutter, paddingHorizontal: space.md },
  cell: { gap: space.sm, marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.lg, paddingVertical: space.md },
  lines: { flex: 1, gap: space.sm },
});
