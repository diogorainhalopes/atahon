import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { FadeOutDown, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { color, duration, ease, radius, size, space } from '@theme';
import { Text } from './Text';

const SHOW_FOR = 4000;

const useToastStore = create<{ toast: { id: number; message: string } | null }>(() => ({ toast: null }));
let nextId = 0;

/** Says that something happened. It never carries the only copy of an error. */
export function showToast(message: string) {
  useToastStore.setState({ toast: { id: ++nextId, message } });
}

/** Rendered once, above every screen. */
export function ToastHost() {
  const insets = useSafeAreaInsets();
  const toast = useToastStore((s) => s.toast);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => useToastStore.setState({ toast: null }), SHOW_FOR);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return (
    <Animated.View
      key={toast.id}
      entering={SlideInDown.duration(duration.slow).easing(ease.out)}
      exiting={FadeOutDown.duration(duration.base)}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[styles.toast, { bottom: insets.bottom + size.tabBar + space.md }]}
    >
      <Text variant="label" tone="onPaper">
        {toast.message}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '92%',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: radius.surface,
    backgroundColor: color.paper,
  },
});
