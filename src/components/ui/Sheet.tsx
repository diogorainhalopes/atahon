import { useCallback, useEffect } from 'react';
import { Modal, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView, ScrollView } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { color, duration, ease, radius, space, spring } from '@theme';
import { Pressable } from 'react-native';
import { EscapeKey } from './EscapeKey';
import { Text } from './Text';
import { useMounted } from './useMounted';

const AnimatedScrollView = Animated.createAnimatedComponent(ScrollView);

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** Stays in place below the scrolling part. */
  footer?: React.ReactNode;
  /** Lets more of the page behind show through, for settings that change that page. */
  seeThrough?: boolean;
}

/** Slides up from the bottom, follows the finger, and closes when it is dragged or flicked down. */
export function Sheet({ visible, onClose, title, children, footer, seeThrough = false }: SheetProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { mounted, unmount, content } = useMounted(visible, { title, children, footer });

  const height = useSharedValue(0);
  /** Distance below the resting place. */
  const y = useSharedValue(windowHeight);
  const scrollY = useSharedValue(0);
  const dragStart = useSharedValue(0);

  const slideOut = useCallback(() => {
    y.value = withTiming(height.value || windowHeight, { duration: duration.base, easing: ease.in }, (done) => {
      if (done) scheduleOnRN(unmount);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- shared values and setState are stable
  }, [windowHeight]);

  useEffect(() => {
    if (!mounted) {
      height.value = 0;
      scrollY.value = 0;
      y.value = windowHeight;
    } else if (visible && height.value > 0) {
      // Opened again while it was closing.
      y.value = withSpring(0, spring.slide);
    } else if (!visible) {
      slideOut();
    }
  }, [visible, mounted, slideOut, windowHeight, height, scrollY, y]);

  const handleLayout = (measured: number) => {
    const first = height.value === 0;
    height.value = measured;
    if (!first || !visible) return;
    y.value = measured;
    y.value = withTiming(0, { duration: duration.slow, easing: ease.out });
  };

  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  const scroll = Gesture.Native();
  const drag = Gesture.Pan()
    .activeOffsetY(8)
    .failOffsetY(-8)
    .failOffsetX([-24, 24])
    .simultaneousWithExternalGesture(scroll)
    .onStart((e) => {
      dragStart.value = e.translationY;
    })
    .onUpdate((e) => {
      // While the list is scrolled down, the finger scrolls it. It takes the sheet at the top.
      if (scrollY.value > 0) {
        dragStart.value = e.translationY;
        return;
      }
      y.value = Math.max(0, e.translationY - dragStart.value);
    })
    .onEnd((e) => {
      const thrown = y.value > 0 && e.velocityY > 700;
      if (thrown || y.value > height.value * 0.4) {
        scheduleOnRN(onClose);
      } else {
        y.value = withSpring(0, { ...spring.slide, velocity: e.velocityY });
      }
    });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: height.value === 0 ? 0 : interpolate(y.value, [0, height.value], [1, 0], 'clamp'),
  }));

  if (!mounted) return null;

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={onClose}>
      <EscapeKey onPress={onClose} />
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, scrimStyle]}>
          <Pressable
            style={[StyleSheet.absoluteFill, { backgroundColor: color.scrim }, seeThrough && styles.lightScrim]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
        </Animated.View>
        <GestureDetector gesture={drag}>
          <Animated.View
            onLayout={(e) => handleLayout(e.nativeEvent.layout.height)}
            style={[styles.sheet, { maxHeight: windowHeight * (seeThrough ? 0.72 : 0.88) }, sheetStyle]}
          >
            <View style={styles.handle} />
            <Text variant="heading" accessibilityRole="header" style={styles.title}>
              {content.title}
            </Text>
            <GestureDetector gesture={scroll}>
              <AnimatedScrollView
                onScroll={onScroll}
                scrollEventThrottle={16}
                overScrollMode="never"
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={styles.scroll}
                contentContainerStyle={{ paddingBottom: content.footer ? space.sm : insets.bottom + space.lg }}
              >
                {content.children}
              </AnimatedScrollView>
            </GestureDetector>
            {content.footer && (
              <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>{content.footer}</View>
            )}
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  lightScrim: { opacity: 0.45 },
  sheet: {
    backgroundColor: color.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    marginTop: 10,
    borderRadius: radius.full,
    backgroundColor: color.pressed,
  },
  title: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: space.sm },
  scroll: { flexGrow: 0, flexShrink: 1 },
  footer: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
});
