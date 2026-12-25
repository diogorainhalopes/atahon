import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { color, space } from '@theme';
import { Text } from '@ui';

export function PageLoadingIndicator({ pageNumber }: { pageNumber: number }) {
  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color={color.paper} />
      <Text variant="numeral" tone="faint" accessibilityLabel={`Loading page ${pageNumber}`}>
        {pageNumber}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, backgroundColor: color.ink },
});
