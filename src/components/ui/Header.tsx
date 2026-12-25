import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft } from 'phosphor-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, size, space } from '@theme';
import { IconButton } from './IconButton';
import { Text } from './Text';

/** The big title at the top of a tab. */
export function TabHeader({ title, note, children }: { title: string; note?: string; children?: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.tab, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.tabTitle}>
        <Text variant="display" accessibilityRole="header" numberOfLines={1} style={styles.shrink}>
          {title}
        </Text>
        {!!note && (
          <Text variant="caption" tone="faint" style={styles.note}>
            {note}
          </Text>
        )}
      </View>
      {children}
    </View>
  );
}

/** The bar at the top of a screen that was opened from another one. */
export function TopBar({ title, clear = false, children }: { title?: string; /** For a bar that lies on artwork. */ clear?: boolean; children?: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  // A deep link can open this screen with nothing behind it.
  const back = () => (router.canGoBack() ? router.back() : router.replace('/library'));
  return (
    <View style={[styles.top, { paddingTop: insets.top, height: insets.top + size.topBar }, clear && styles.clear]}>
      <IconButton icon={ArrowLeft} label="Back" onPress={back} floating={clear} />
      <View style={styles.topTitle}>
        {!!title && (
          <Text variant="heading" accessibilityRole="header" numberOfLines={1}>
            {title}
          </Text>
        )}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    paddingBottom: space.sm,
    backgroundColor: color.ink,
  },
  tabTitle: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  shrink: { flexShrink: 1 },
  note: { fontVariant: ['tabular-nums'] },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xs, backgroundColor: color.ink },
  clear: { backgroundColor: color.clear },
  topTitle: { flex: 1, paddingHorizontal: space.sm },
});
