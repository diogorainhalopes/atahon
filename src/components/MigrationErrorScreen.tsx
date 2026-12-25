import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@theme/ThemeProvider';
import { radius, space } from '@theme/theme';
import { typeScale } from '@theme/typeScale';

const NEW_ISSUE_URL = 'https://github.com/diogorainhalopes/atahon/issues/new?template=bug.yml';

/** Shown instead of the app when the database could not be updated. */
export function MigrationErrorScreen({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const t = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: t.background }]}>
      <Text accessibilityRole="header" style={[typeScale.h1, { color: t.inkPrimary }]}>
        Your library could not be updated
      </Text>
      <Text style={[typeScale.bodyLg, { color: t.inkSecondary }]}>
        Nothing was deleted. Try again, and if it keeps failing, report the message below. Do not
        uninstall Atahon or clear its data, because that would delete your library.
      </Text>
      <Text
        selectable
        style={[typeScale.bodySm, styles.detail, { color: t.inkSecondary, backgroundColor: t.surfaceElevated }]}
      >
        {error.message}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        style={[styles.button, { backgroundColor: t.accent }]}
      >
        <Text style={[typeScale.h3, { color: t.background }]}>Try again</Text>
      </Pressable>
      <Pressable
        accessibilityRole="link"
        onPress={() => Linking.openURL(NEW_ISSUE_URL)}
        style={[styles.button, { borderWidth: 1, borderColor: t.borderStrong }]}
      >
        <Text style={[typeScale.h3, { color: t.inkPrimary }]}>Report the problem</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: space['2xl'], gap: space.lg },
  detail: { padding: space.md, borderRadius: radius.lg },
  button: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
  },
});
