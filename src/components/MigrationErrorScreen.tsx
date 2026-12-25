import { Linking, StyleSheet, View } from 'react-native';
import { color, radius, space } from '@theme';
import { Button, Text } from '@ui';

const NEW_ISSUE_URL = 'https://github.com/diogorainhalopes/atahon/issues/new?template=bug.yml';

/** Shown instead of the app when the database could not be updated. */
export function MigrationErrorScreen({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <View style={styles.container}>
      <Text variant="title" accessibilityRole="header">
        Your library could not be updated
      </Text>
      <Text tone="muted">
        Nothing was deleted. Try again, and if it keeps failing, report the message below. Do not uninstall Atahon or
        clear its data, because that would delete your library.
      </Text>
      <Text selectable variant="caption" tone="muted" style={styles.detail}>
        {error.message}
      </Text>
      <Button label="Try again" onPress={onRetry} />
      <Button label="Report the problem" kind="soft" onPress={() => Linking.openURL(NEW_ISSUE_URL)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', gap: space.lg, padding: space.xl, backgroundColor: color.ink },
  detail: { padding: space.lg, borderRadius: radius.surface, backgroundColor: color.raised },
});
