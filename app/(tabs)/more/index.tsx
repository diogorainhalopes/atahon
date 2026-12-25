import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Database, DownloadSimple, GearSix, Info, PuzzlePiece, Stack } from 'phosphor-react-native';
import { color } from '@theme';
import { ListRow, TabHeader } from '@ui';
import { useTabBarSpace } from '@components/TabBar';
import { useInstalledExtensions } from '@queries/extensions';
import { useDownloadStore } from '@stores/downloadStore';
import { plural } from '@utils/format';

export default function MoreScreen() {
  const router = useRouter();
  const paddingBottom = useTabBarSpace();
  const { data: extensions } = useInstalledExtensions();
  const downloading = useDownloadStore(
    (s) => s.queue.filter((item) => item.status === 'queued' || item.status === 'downloading').length,
  );

  return (
    <View style={styles.screen}>
      <TabHeader title="More" />
      <ScrollView contentContainerStyle={{ paddingBottom }}>
        <ListRow
          icon={DownloadSimple}
          title="Downloads"
          subtitle={downloading > 0 ? `${plural(downloading, 'chapter')} left to download` : 'Chapters saved on this device'}
          opens
          onPress={() => router.push('/downloads')}
        />
        <ListRow
          icon={Stack}
          title="Buckets"
          subtitle="Your own groups of manga"
          opens
          onPress={() => router.push('/buckets')}
        />
        <ListRow
          icon={PuzzlePiece}
          title="Extensions"
          subtitle={extensions?.length ? `${extensions.length} installed` : 'Where manga comes from'}
          opens
          onPress={() => router.push('/extensions')}
        />
        <ListRow
          icon={Database}
          title="Repositories"
          subtitle="Where extensions come from"
          opens
          onPress={() => router.push('/extensions/repos')}
        />
        <View style={styles.gap} />
        <ListRow icon={GearSix} title="Settings" opens onPress={() => router.push('/settings')} />
        <ListRow icon={Info} title="About" opens onPress={() => router.push('/about')} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  gap: { height: 24 },
});
