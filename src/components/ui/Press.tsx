import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type CSSTransitionProperties, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { spring } from '@theme';
import { haptic } from '@utils/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PressProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle | (ViewStyle & CSSTransitionProperties)>;
  /** How far it sinks under the finger. */
  sink?: number;
  ref?: React.Ref<React.ComponentRef<typeof Pressable>>;
}

/** A pressable that sinks under the finger. For covers and buttons; list rows use a ripple. */
export function Press({ style, sink = 0.96, onPressIn, onPressOut, onLongPress, ...rest }: PressProps) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...rest}
      onPressIn={(e) => {
        scale.value = withSpring(sink, spring.press);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withSpring(1, spring.press);
        onPressOut?.(e);
      }}
      onLongPress={
        onLongPress &&
        ((e) => {
          haptic('hold');
          onLongPress(e);
        })
      }
      style={[style, animated]}
    />
  );
}
