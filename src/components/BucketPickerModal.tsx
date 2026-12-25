import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { space } from '@theme';
import { Button, RowsSkeleton, Sheet, SwitchRow, Text } from '@ui';
import { useCategories, useCategoryIdsForManga, useToggleMangaInCategory } from '@queries/categories';

interface BucketPickerModalProps {
  visible: boolean;
  onClose: () => void;
  mangaIds: number[];
}

/** Puts one or more manga in buckets. Changes are saved as they are made. */
export function BucketPickerModal({ visible, onClose, mangaIds }: BucketPickerModalProps) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const { data: buckets = [], isLoading } = useCategories();
  const { data: current } = useCategoryIdsForManga(mangaIds[0] ?? -1);
  const toggle = useToggleMangaInCategory();
  const single = mangaIds.length === 1;

  // One manga shows the buckets it is in. Several can be in different ones, so they start blank.
  useEffect(() => {
    if (visible) setChosen(new Set(single ? current : []));
  }, [visible, current, single]);

  const change = (categoryId: number, add: boolean) => {
    setChosen((before) => {
      const next = new Set(before);
      if (add) next.add(categoryId);
      else next.delete(categoryId);
      return next;
    });
    for (const mangaId of mangaIds) toggle.mutate({ mangaId, categoryId, add });
  };

  const openBuckets = () => {
    onClose();
    router.push('/buckets');
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={single ? 'Buckets' : `Add ${mangaIds.length} manga to buckets`}
      footer={
        buckets.length > 0 ? (
          <Button label="Done" onPress={onClose} style={styles.wide} />
        ) : (
          <Button label="Create a bucket" onPress={openBuckets} style={styles.wide} />
        )
      }
    >
      {isLoading ? (
        <RowsSkeleton rows={3} />
      ) : (
        <View style={styles.list}>
          {buckets.length === 0 && (
            <Text tone="muted">Buckets are your own groups of manga. You have not made one yet.</Text>
          )}
          {buckets.map((bucket) => (
            <SwitchRow
              key={bucket.id}
              flush
              label={bucket.name}
              value={chosen.has(bucket.id)}
              onChange={(add) => change(bucket.id, add)}
            />
          ))}
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: space.xl },
  wide: { flex: 1 },
});
