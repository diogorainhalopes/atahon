import { StyleSheet, View } from 'react-native';
import { ArrowClockwise } from 'phosphor-react-native';
import { color, space } from '@theme';
import { Button, Text } from '@ui';

interface PageErrorViewProps {
  pageNumber: number;
  error?: string;
  onRetry: () => void;
}

export function PageErrorView({ pageNumber, error, onRetry }: PageErrorViewProps) {
  return (
    <View style={styles.container}>
      <Text variant="title">Page {pageNumber} did not load</Text>
      {!!error && (
        <Text variant="caption" tone="muted" numberOfLines={3}>
          {error}
        </Text>
      )}
      <Button label="Try again" icon={ArrowClockwise} onPress={onRetry} style={styles.button} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', gap: space.md, padding: space.xl, backgroundColor: color.ink },
  button: { alignSelf: 'flex-start' },
});
