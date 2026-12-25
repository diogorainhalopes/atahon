import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BookOpenText, GithubLogo } from 'phosphor-react-native';
import { color, space } from '@theme';
import { ListRow, Text, TopBar } from '@ui';

export default function AboutScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <TopBar title="About" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}>
        <View style={styles.intro}>
          <Image source={require('../ATAHON.png')} style={styles.logo} contentFit="contain" accessible={false} />
          <View>
            <Text variant="display">Atahon</Text>
            <Text variant="caption" tone="faint">
              Version {Constants.expoConfig?.version}
            </Text>
          </View>
          <Text tone="muted">
            A manga reader that runs Mihon and Tachiyomi extensions. Your library, history and downloads stay on this
            device.
          </Text>
          <Text tone="muted">
            Atahon exists because of Mihon, Tachiyomi and the people who write and maintain extensions for them. Thank
            you.
          </Text>
        </View>
        <ListRow
          icon={BookOpenText}
          title="Documentation"
          opens
          accessibilityRole="link"
          onPress={() => Linking.openURL('https://diogorainhalopes.github.io/atahon/')}
        />
        <ListRow
          icon={GithubLogo}
          title="Source code"
          opens
          accessibilityRole="link"
          onPress={() => Linking.openURL('https://github.com/diogorainhalopes/atahon')}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  intro: { gap: space.lg, padding: space.lg, paddingBottom: space.xl },
  logo: { width: 88, height: 88 },
});
