import { StyleSheet, View } from 'react-native';
import { Minus, Plus } from 'phosphor-react-native';
import { color, radius } from '@theme';
import { haptic } from '@utils/haptics';
import { IconButton } from './IconButton';
import { Text } from './Text';

interface StepperProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

export function Stepper({ label, value, min, max, onChange }: StepperProps) {
  const step = (by: number) => {
    haptic('tick');
    onChange(value + by);
  };
  return (
    <View style={styles.stepper}>
      <IconButton icon={Minus} label={`Fewer ${label}`} onPress={() => step(-1)} disabled={value <= min} />
      <Text variant="numeral" style={styles.value} accessibilityLiveRegion="polite" accessibilityLabel={`${value} ${label}`}>
        {value}
      </Text>
      <IconButton icon={Plus} label={`More ${label}`} onPress={() => step(1)} disabled={value >= max} />
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.full, backgroundColor: color.raised },
  value: { minWidth: 28, textAlign: 'center' },
});
