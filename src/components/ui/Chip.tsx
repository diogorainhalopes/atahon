import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { color, duration, radius, space } from '@theme';
import { haptic } from '@utils/haptics';
import { Press } from './Press';
import { Text } from './Text';

/** A filter that can be on or off. */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Press
      onPress={() => {
        haptic('tick');
        onPress();
      }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      style={styles.target}
    >
      <Animated.View
        style={[
          styles.chip,
          {
            backgroundColor: selected ? color.accent : color.raised,
            transitionProperty: 'backgroundColor',
            transitionDuration: duration.fast,
          },
        ]}
      >
        <Text variant="label" tone={selected ? 'onPaper' : 'muted'}>
          {label}
        </Text>
      </Animated.View>
    </Press>
  );
}

/** A label that cannot be pressed, such as a genre. */
export function Tag({ label }: { label: string }) {
  return (
    <View style={styles.tag}>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  target: { minHeight: 48, justifyContent: 'center' },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: radius.full,
  },
  tag: {
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: color.line,
  },
});
