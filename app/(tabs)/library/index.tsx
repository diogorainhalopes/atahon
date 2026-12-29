import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { useQueryClient } from '@tanstack/react-query';
import { Books, FolderOpen, FunnelSimple, MagnifyingGlass, SlidersHorizontal, Stack, Trash } from '@icons';
import { color, space } from '@theme';
import { Banner, Button, Cover, CoverGridSkeleton, EmptyState, IconButton, ListRow, TabHeader, Text } from '@ui';
import { BucketPickerModal } from '@components/BucketPickerModal';
import { ContinueCard } from '@components/ContinueCard';
import { CoverCard, useCoverGrid } from '@components/CoverCard';
import { useOpenManga } from '@components/CoverFlight';
import LibraryFilterSheet, { type MangaReadingStatus } from '@components/LibraryFilterSheet';
import { RemoveFromLibraryDialog } from '@components/RemoveFromLibraryDialog';
import { SelectionActions, SelectionHeader } from '@components/Selection';
import { useTabBar, useTabBarSpace } from '@components/TabBar';
import { useRefreshOnFocus } from '@hooks/useRefreshOnFocus';
import { mangaKeys, useLibraryChapterCounts, useLibraryManga } from '@queries/manga';
import { useTroubledManga } from '@queries/move';
import { useSettingsStore } from '@stores/settingsStore';
import type { Manga } from '@db/schema';

const COLUMNS = { small: 4, medium: 3, large: 2 } as const;
const STATUS_COMPLETED = 2;

type Counts = { total: number; readCount: number };

function readingStatus(manga: Manga, counts?: Counts): MangaReadingStatus {
  if (manga.status === STATUS_COMPLETED) return 'completed';
  if (!counts || counts.readCount === 0) return 'not_started';
  return counts.readCount >= counts.total ? 'caught_up' : 'reading';
}

function toggled<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
}

export default function LibraryScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const openManga = useOpenManga();
  const paddingBottom = useTabBarSpace();

  const [viewOpen, setViewOpen] = useState(false);
  const [filters, setFilters] = useState<Set<MangaReadingStatus>>(new Set());
  /** Null while nothing is being selected. */
  const [selected, setSelected] = useState<Set<number> | null>(null);
  const [bucketing, setBucketing] = useState(false);
  const [removing, setRemoving] = useState<number[] | null>(null);

  const { data: library } = useLibraryManga();
  const ids = useMemo(() => (library ?? []).map((m) => m.id), [library]);
  const { data: counts } = useLibraryChapterCounts(ids);
  useRefreshOnFocus(() => queryClient.invalidateQueries({ queryKey: mangaKeys.library() }));

  const troubled = useTroubledManga();

  const layout = useSettingsStore((s) => s.libraryDisplayMode);
  const gridSize = useSettingsStore((s) => s.gridSize);
  const grid = useCoverGrid(COLUMNS[gridSize]);
  const isList = layout === 'list';

  const shown = useMemo(
    () => (library ?? []).filter((m) => filters.size === 0 || filters.has(readingStatus(m, counts?.[m.id]))),
    [library, counts, filters],
  );

  const selecting = selected !== null;
  const stopSelecting = useCallback(() => setSelected(null), []);

  useEffect(() => {
    useTabBar.setState({ hidden: selecting });
    if (!selecting) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      stopSelecting();
      return true;
    });
    return () => {
      back.remove();
      useTabBar.setState({ hidden: false });
    };
  }, [selecting, stopSelecting]);

  const renderItem = ({ item }: { item: Manga }) => {
    const { total = 0, readCount = 0 } = counts?.[item.id] ?? {};
    const isSelected = selected?.has(item.id) ?? false;
    const select = () => setSelected((before) => toggled(before ?? new Set<number>(), item.id));

    if (isList) {
      return (
        <ListRow
          leading={<Cover uri={item.thumbnailUrl} sourceId={item.sourceId} title={item.title} width={46} />}
          title={item.title}
          titleLines={2}
          subtitle={total > 0 ? `${readCount} of ${total} read` : undefined}
          trailing={
            total > readCount && (
              <Text variant="numeral" tone="muted" accessibilityLabel={`${total - readCount} unread`}>
                {total - readCount}
              </Text>
            )
          }
          selected={isSelected}
          onPress={selecting ? select : () => openManga(item)}
          onLongPress={select}
        />
      );
    }
    return (
      <CoverCard
        title={item.title}
        uri={item.thumbnailUrl}
        sourceId={item.sourceId}
        width={grid.coverWidth}
        unread={total - readCount}
        progress={total > 0 ? readCount / total : 0}
        selected={isSelected}
        onPress={selecting ? select : (from) => openManga(item, from)}
        onLongPress={select}
      />
    );
  };

  return (
    <View style={styles.screen}>
      {selecting ? (
        <SelectionHeader
          count={selected.size}
          onClose={stopSelecting}
          onSelectAll={() => setSelected(new Set(shown.map((m) => m.id)))}
        />
      ) : (
        <TabHeader title="Library" note={library?.length ? String(library.length) : undefined}>
          <IconButton icon={MagnifyingGlass} label="Search" onPress={() => router.push('/search')} />
          <IconButton icon={Stack} label="Buckets" onPress={() => router.push('/buckets')} />
          <IconButton
            icon={SlidersHorizontal}
            label={filters.size > 0 ? 'View, filters on' : 'View'}
            dot={filters.size > 0}
            onPress={() => setViewOpen(true)}
          />
        </TabHeader>
      )}

      {!library ? (
        <CoverGridSkeleton columns={grid.columns} width={grid.coverWidth} />
      ) : library.length === 0 ? (
        <EmptyState
          icon={Books}
          title="Your library is empty"
          message="Find something to read and add it. It stays here, and new chapters show up in Updates."
          action={{ label: 'Browse manga', onPress: () => router.navigate('/browse') }}
        />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={FunnelSimple}
          title="Nothing matches"
          message="No manga in your library fits these filters."
          action={{ label: 'Clear filters', onPress: () => setFilters(new Set()) }}
        />
      ) : (
        <FlashList
          key={isList ? 'list' : grid.columns}
          data={shown}
          extraData={[counts, selected]}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          numColumns={isList ? 1 : grid.columns}
          ListHeaderComponent={
            filters.size === 0 && !selecting ? (
              <>
                {troubled.length > 0 && (
                  <View style={!isList && styles.gridBanner}>
                    <Banner message={`${troubled.length} manga no longer ${troubled.length === 1 ? 'gets' : 'get'} new chapters.`}>
                      <Button label="Fix" kind="plain" compact onPress={() => router.push('/move')} />
                    </Banner>
                  </View>
                )}
                <View style={isList && styles.listCard}>
                  <ContinueCard />
                </View>
              </>
            ) : null
          }
          contentContainerStyle={{ ...(isList ? null : grid.padding), paddingTop: space.xs, paddingBottom }}
        />
      )}

      <SelectionActions
        visible={selecting}
        disabled={selected?.size === 0}
        actions={[
          { icon: FolderOpen, label: 'Add to bucket', onPress: () => setBucketing(true) },
          { icon: Trash, label: 'Remove', danger: true, onPress: () => setRemoving([...(selected ?? [])]) },
        ]}
      />
      <LibraryFilterSheet
        visible={viewOpen}
        onClose={() => setViewOpen(false)}
        activeFilters={filters}
        onToggle={(status) => setFilters((before) => toggled(before, status))}
        onClear={() => setFilters(new Set())}
      />
      <BucketPickerModal
        visible={bucketing}
        mangaIds={[...(selected ?? [])]}
        onClose={() => {
          setBucketing(false);
          stopSelecting();
        }}
      />
      <RemoveFromLibraryDialog mangaIds={removing} onClose={() => setRemoving(null)} onRemoved={stopSelecting} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Level with the covers, which start closer to the edge than a banner does.
  gridBanner: { marginHorizontal: space.gutter / 2 - space.lg },
  screen: { flex: 1, backgroundColor: color.ink },
  listCard: { paddingHorizontal: space.md },
});
