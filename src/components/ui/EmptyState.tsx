import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { Icon } from 'phosphor-react-native';
import { color, duration, space } from '@theme';
import { Button, type ButtonProps } from './Button';
import { Text } from './Text';

export interface EmptyStateProps {
  icon?: Icon;
  title: string;
  message?: string;
  action?: Pick<ButtonProps, 'label' | 'onPress' | 'icon' | 'loading'>;
  secondAction?: Pick<ButtonProps, 'label' | 'onPress'>;
  style?: StyleProp<ViewStyle>;
}

/** Fills a screen that has nothing to show, or that failed, and says what to do next. */
export function EmptyState({ icon: IconGlyph, title, message, action, secondAction, style }: EmptyStateProps) {
  return (
    <Animated.View entering={FadeIn.duration(duration.base)} style={[styles.container, style]}>
      {IconGlyph && <IconGlyph size={40} color={color.faint} weight="light" />}
      <View style={styles.text}>
        <Text variant="title">{title}</Text>
        {!!message && <Text tone="muted">{message}</Text>}
      </View>
      {(action || secondAction) && (
        <View style={styles.actions}>
          {action && <Button {...action} />}
          {secondAction && <Button {...secondAction} kind="soft" />}
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: 'center', gap: space.lg, padding: space.xl, paddingBottom: 96 },
  text: { gap: space.sm, maxWidth: 340 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
});
