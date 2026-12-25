import { useEffect } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell, Books, ClockCounterClockwise, Compass, DotsThreeCircle, type Icon } from 'phosphor-react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { create } from 'zustand';
import { color, duration, ease, radius, size } from '@theme';
import { Text } from '@ui';

const TABS: Record<string, { label: string; icon: Icon }> = {
  'library/index': { label: 'Library', icon: Books },
  browse: { label: 'Browse', icon: Compass },
  'updates/index': { label: 'Updates', icon: Bell },
  'history/index': { label: 'History', icon: ClockCounterClockwise },
  'more/index': { label: 'More', icon: DotsThreeCircle },
};

const PILL = { width: 60, height: 34, top: 7 };

/** Selecting covers replaces the tabs with actions for the selection. */
export const useTabBar = create<{ hidden: boolean }>(() => ({ hidden: false }));

/** Room a list in a tab needs at its end. */
export function useTabBarSpace() {
  return useSafeAreaInsets().bottom + size.tabBar + 16;
}

export function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const hidden = useTabBar((s) => s.hidden);
  const height = size.tabBar + insets.bottom;
  const step = width / state.routes.length;
  const target = state.index * step + (step - PILL.width) / 2;

  // Two ends of one drop of ink. One moves ahead of the other, so it stretches on the way.
  const head = useSharedValue(target);
  const tail = useSharedValue(target);
  useEffect(() => {
    head.value = withSpring(target, { damping: 32, stiffness: 520, mass: 0.7 });
    tail.value = withSpring(target, { damping: 30, stiffness: 240, mass: 0.7 });
  }, [target, head, tail]);
  const pill = useAnimatedStyle(() => ({
    width: PILL.width + Math.abs(head.value - tail.value),
    transform: [{ translateX: Math.min(head.value, tail.value) }],
  }));

  const away = useSharedValue(0);
  useEffect(() => {
    away.value = withTiming(hidden ? 1 : 0, { duration: duration.base, easing: hidden ? ease.in : ease.out });
  }, [hidden, away]);
  const bar = useAnimatedStyle(() => ({ transform: [{ translateY: away.value * height }] }));

  return (
    <Animated.View
      style={[styles.bar, { height, paddingBottom: insets.bottom }, bar]}
      pointerEvents={hidden ? 'none' : 'auto'}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      accessibilityRole="tablist"
    >
      <Animated.View style={[styles.pill, pill]} />
      {state.routes.map((route, index) => {
        const tab = TABS[route.name];
        if (!tab) return null;
        const focused = state.index === index;
        return (
          <Pressable
            key={route.key}
            onPress={() => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={tab.label}
            style={styles.tab}
          >
            <View style={styles.icon}>
              <tab.icon size={size.icon} color={focused ? color.onPaper : color.muted} weight={focused ? 'fill' : 'regular'} />
            </View>
            <Text variant="small" tone={focused ? 'paper' : 'faint'} numberOfLines={1} maxFontSizeMultiplier={1.15}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    backgroundColor: color.ink,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  pill: {
    position: 'absolute',
    top: PILL.top,
    left: 0,
    height: PILL.height,
    borderRadius: radius.full,
    backgroundColor: color.accent,
  },
  tab: { flex: 1, alignItems: 'center', gap: 4, paddingTop: PILL.top },
  icon: { height: PILL.height, justifyContent: 'center' },
});
