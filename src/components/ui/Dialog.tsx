import { useEffect } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { color, duration, ease, radius, space } from '@theme';
import { Button, type ButtonProps } from './Button';
import { EscapeKey } from './EscapeKey';
import { Text } from './Text';
import { useMounted } from './useMounted';

type Action = Pick<ButtonProps, 'label' | 'onPress' | 'loading' | 'disabled' | 'kind'>;

export interface DialogProps {
  visible: boolean;
  /** Called by Back, a tap outside, and the cancel button. */
  onClose: () => void;
  title: string;
  message?: string;
  children?: React.ReactNode;
  confirm: Action;
  /** Label of the button that closes the dialog. Null leaves it out. */
  cancel?: string | null;
}

/** For a decision that has to be made before anything else happens. */
export function Dialog({ visible, onClose, title, message, children, confirm, cancel = 'Cancel' }: DialogProps) {
  const { mounted, unmount, content } = useMounted(visible, { title, message, children, confirm, cancel });
  const shown = useSharedValue(0);

  useEffect(() => {
    if (!mounted) return;
    shown.value = withTiming(
      visible ? 1 : 0,
      { duration: visible ? duration.base : duration.fast, easing: visible ? ease.out : ease.in },
      (done) => {
        if (done && !visible) scheduleOnRN(unmount);
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- shared values and setState are stable
  }, [visible, mounted]);

  const scrim = useAnimatedStyle(() => ({ opacity: shown.value }));
  const card = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ scale: interpolate(shown.value, [0, 1], [0.94, 1]) }],
  }));

  if (!mounted) return null;

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={onClose}>
      <EscapeKey onPress={onClose} />
      <Animated.View style={[StyleSheet.absoluteFill, scrim]}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: color.scrim }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
      </Animated.View>
      <KeyboardAvoidingView behavior="padding" style={styles.center} pointerEvents="box-none">
        <Animated.View style={[styles.card, card]}>
          <Text variant="heading" accessibilityRole="header">
            {content.title}
          </Text>
          {!!content.message && <Text tone="muted">{content.message}</Text>}
          {content.children}
          <View style={styles.actions}>
            {content.cancel !== null && <Button label={content.cancel} kind="soft" onPress={onClose} style={styles.action} />}
            <Button {...content.confirm} style={styles.action} />
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  card: {
    width: '100%',
    maxWidth: 380,
    gap: space.md,
    padding: space.xl,
    borderRadius: radius.sheet,
    borderCurve: 'continuous',
    backgroundColor: color.surface,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  action: { flexGrow: 1 },
});
