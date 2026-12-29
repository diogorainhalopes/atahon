import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, Trash } from '@icons';
import { color, space } from '@theme';
import { CoverGridSkeleton, Dialog, EmptyState, IconButton, TopBar } from '@ui';
import { CoverCard, useCoverGrid } from '@components/CoverCard';
import { useOpenManga } from '@components/CoverFlight';
import { useCategories, useDeleteCategory, useMangaInCategory } from '@queries/categories';

export default function BucketScreen() {
  const bucketId = Number(useLocalSearchParams<{ bucketId: string }>().bucketId);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const openManga = useOpenManga();
  const grid = useCoverGrid(3);
  const { data: buckets } = useCategories();
  const { data: manga } = useMangaInCategory(bucketId);
  const remove = useDeleteCategory();
  const [deleting, setDeleting] = useState(false);
  const name = buckets?.find((b) => b.id === bucketId)?.name;

  return (
    <View style={styles.screen}>
      <TopBar title={name}>
        <IconButton icon={Trash} label="Delete bucket" onPress={() => setDeleting(true)} />
      </TopBar>
      {!manga ? (
        <CoverGridSkeleton columns={grid.columns} width={grid.coverWidth} />
      ) : manga.length === 0 ? (
        <EmptyState
          icon={Stack}
          title="This bucket is empty"
          message="Hold a cover in your library to pick manga, then add them to a bucket."
          action={{ label: 'Go to library', onPress: () => router.navigate('/library') }}
        />
      ) : (
        <FlashList
          data={manga}
          numColumns={grid.columns}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item }) => (
            <CoverCard title={item.title} uri={item.thumbnailUrl} sourceId={item.sourceId} width={grid.coverWidth} onPress={(from) => openManga(item, from)} />
          )}
          contentContainerStyle={{ ...grid.padding, paddingBottom: insets.bottom + space.xl }}
        />
      )}
      <Dialog
        visible={deleting}
        onClose={() => setDeleting(false)}
        title={`Delete ${name ?? 'bucket'}?`}
        message="Only the bucket is deleted. The manga in it stay in your library."
        confirm={{
          label: 'Delete',
          kind: 'danger',
          loading: remove.isPending,
          onPress: () =>
            remove.mutate(
              { id: bucketId },
              {
                onSuccess: () => router.back(),
                onSettled: () => setDeleting(false),
              },
            ),
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: color.ink } });
