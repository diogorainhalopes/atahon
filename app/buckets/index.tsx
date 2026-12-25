import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus, Stack } from 'phosphor-react-native';
import { color, radius, space } from '@theme';
import { Dialog, EmptyState, IconButton, Press, Text, TextField, TopBar } from '@ui';
import { useBucketPreviews, useCategories, useCategoryMangaCounts, useCreateCategory } from '@queries/categories';

const TILES = [0, 1, 2, 3];

/** Up to four covers, cut into the panels of a page. */
function Panels({ covers }: { covers: string[] }) {
  return (
    <View style={styles.panels}>
      {TILES.map((i) => (
        <View key={i} style={styles.panel}>
          {covers[i] && <Image source={{ uri: covers[i] }} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} />}
        </View>
      ))}
    </View>
  );
}

export default function BucketsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { data: buckets } = useCategories();
  const ids = useMemo(() => (buckets ?? []).map((b) => b.id), [buckets]);
  const { data: counts = {} } = useCategoryMangaCounts(ids);
  const { data: previews = {} } = useBucketPreviews(ids);
  const create = useCreateCategory();

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const startCreating = () => {
    setName('');
    setError(null);
    setCreating(true);
  };
  const save = () => {
    const wanted = name.trim();
    if (!wanted) return setError('Give the bucket a name.');
    if (buckets?.some((b) => b.name.toLowerCase() === wanted.toLowerCase())) {
      return setError('You already have a bucket with this name.');
    }
    create.mutate(
      { name: wanted },
      { onSuccess: () => setCreating(false), onError: () => setError('The bucket could not be saved. Try again.') },
    );
  };

  return (
    <View style={styles.screen}>
      <TopBar title="Buckets">
        <IconButton icon={Plus} label="New bucket" onPress={startCreating} />
      </TopBar>
      <FlatList
        data={buckets}
        numColumns={2}
        keyExtractor={(item) => String(item.id)}
        columnWrapperStyle={styles.columns}
        renderItem={({ item }) => (
          <Press
            onPress={() => router.push({ pathname: '/buckets/[bucketId]', params: { bucketId: item.id } })}
            accessibilityLabel={`${item.name}, ${counts[item.id] ?? 0} manga`}
            style={{ width: (width - space.lg * 2 - space.md) / 2 }}
          >
            <Panels covers={previews[item.id] ?? []} />
            <Text variant="heading" numberOfLines={1} style={styles.name}>
              {item.name}
            </Text>
            <Text variant="caption" tone="faint">
              {counts[item.id] ?? 0} manga
            </Text>
          </Press>
        )}
        ListEmptyComponent={
          buckets ? (
            <EmptyState
              icon={Stack}
              title="No buckets yet"
              message="Group manga any way you like: by mood, by season, or what to read next."
              action={{ label: 'New bucket', onPress: startCreating }}
            />
          ) : null
        }
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + space.xl }]}
      />
      <Dialog
        visible={creating}
        onClose={() => setCreating(false)}
        title="New bucket"
        confirm={{ label: 'Create', loading: create.isPending, onPress: save }}
      >
        <TextField
          label="Name"
          value={name}
          error={error}
          autoFocus
          autoCapitalize="sentences"
          maxLength={40}
          returnKeyType="done"
          onSubmitEditing={save}
          onChangeText={(text) => {
            setName(text);
            setError(null);
          }}
        />
      </Dialog>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  list: { flexGrow: 1, gap: space.xl, paddingTop: space.sm },
  columns: { gap: space.md, paddingHorizontal: space.lg },
  panels: { flexDirection: 'row', flexWrap: 'wrap', gap: 3, aspectRatio: 0.9 },
  panel: { width: '49%', flexGrow: 1, height: '49%', borderRadius: radius.cover, overflow: 'hidden', backgroundColor: color.surface },
  name: { paddingTop: space.sm },
});
