import { requireNativeView } from 'expo';
import { StyleSheet, type ViewProps } from 'react-native';

const NativeEscapeKey = requireNativeView<ViewProps & { onEscape: () => void }>('EscapeKey');

/** Put this inside a `Modal`, which does not notice Escape on a keyboard by itself. */
export function EscapeKey({ onPress }: { onPress: () => void }) {
  return <NativeEscapeKey testID="escape-key" onEscape={() => onPress()} style={styles.hidden} pointerEvents="none" />;
}

const styles = StyleSheet.create({ hidden: { position: 'absolute', width: 0, height: 0 } });
