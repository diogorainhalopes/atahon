import { FlatList, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckCircle } from '@icons';
import { color, space } from '@theme';
import { Cover, EmptyState, ListRow, Text, TopBar } from '@ui';
import { describeTrouble } from '@/library/sourceTrouble';
import { useTroubledManga } from '@queries/move';

/** Library manga whose source stopped working. */
export default function TroubledMangaScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const troubled = useTroubledManga();

  return (
    <View style={styles.screen}>
      <TopBar title="No longer updating" />
      <FlatList
        data={troubled}
        keyExtractor={({ manga }) => String(manga.id)}
        renderItem={({ item: { manga, trouble } }) => (
          <ListRow
            leading={<Cover uri={manga.thumbnailUrl} sourceId={manga.sourceId} title={manga.title} width={46} />}
            title={manga.title}
            subtitle={describeTrouble(trouble)}
            subtitleLines={2}
            opens
            onPress={() => router.push({ pathname: '/move/[mangaId]', params: { mangaId: manga.id, from: 'list' } })}
          />
        )}
        ListHeaderComponent={
          troubled.length > 0 ? (
            <Text tone="muted" style={styles.intro}>
              Choose one to look for it on your other sources. Your progress moves with it.
            </Text>
          ) : null
        }
        ListEmptyComponent={
          <EmptyState
            icon={CheckCircle}
            title="Everything updates"
            message="Every manga in your library has a source that works."
            action={{ label: 'Back to library', onPress: () => router.dismissTo('/library') }}
          />
        }
        contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + space.xl }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  intro: { paddingHorizontal: space.lg, paddingVertical: space.sm },
});
