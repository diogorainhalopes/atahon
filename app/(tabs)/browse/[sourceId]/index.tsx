import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { MagnifyingGlass, SlidersHorizontal, WarningCircle, X } from 'phosphor-react-native';
import { color, space } from '@theme';
import {
  Banner,
  Button,
  CoverGridSkeleton,
  EmptyState,
  IconButton,
  SearchField,
  Segmented,
  showToast,
  TopBar,
} from '@ui';
import type { Filter, SManga } from '@/types/extensions';
import { CoverCard, useCoverGrid } from '@components/CoverCard';
import { useOpenManga, type Rect } from '@components/CoverFlight';
import FilterSheet from '@components/FilterSheet';
import { useTabBarSpace } from '@components/TabBar';
import { useLibrarySourceUrls } from '@queries/manga';
import {
  useLatestUpdates,
  usePopularManga,
  useSearchManga,
  useSourceFilters,
  useUpsertBrowseManga,
} from '@queries/sources';
import { Logger } from '@utils/logger';

type Feed = 'popular' | 'latest';

const FEEDS: { label: string; value: Feed }[] = [
  { label: 'Popular', value: 'popular' },
  { label: 'Latest', value: 'latest' },
];
/** Every search is a request to the source, so it waits for a pause in the typing. */
const TYPING_PAUSE = 450;

function explain(error: Error | null): { title: string; message: string } {
  const message = error?.message ?? '';
  if (/Expected URL scheme|not found|configuration/.test(message)) {
    return { title: 'This source needs setup', message: 'It has settings that Atahon cannot open yet.' };
  }
  return { title: 'Could not load manga', message: message || 'The source did not answer.' };
}

export default function SourceScreen() {
  const { sourceId, name } = useLocalSearchParams<{ sourceId: string; name: string }>();
  const openManga = useOpenManga();
  const grid = useCoverGrid(3);
  const paddingBottom = useTabBarSpace();

  const [feed, setFeed] = useState<Feed>('popular');
  /** Null while the search field is closed. */
  const [typed, setTyped] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<Filter[]>([]);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed?.trim() ?? ''), typed ? TYPING_PAUSE : 0);
    return () => clearTimeout(timer);
  }, [typed]);

  const { data: libraryUrls } = useLibrarySourceUrls(sourceId);
  const { data: sourceFilters, isLoading: filtersLoading } = useSourceFilters(sourceId);
  const upsert = useUpsertBrowseManga();
  const filterList = useMemo(() => ({ filters }), [filters]);

  const searching = query.length > 0 || filters.length > 0;
  const popular = usePopularManga(sourceId);
  const latest = useLatestUpdates(sourceId, !searching && feed === 'latest');
  const search = useSearchManga(sourceId, query, searching, filterList);
  const active = searching ? search : feed === 'latest' ? latest : popular;

  const mangas = useMemo(() => {
    // Sources repeat entries when their list moves between two pages.
    const byUrl = new Map((active.data?.pages ?? []).flatMap((p) => p.mangas).map((m) => [m.url, m]));
    return [...byUrl.values()];
  }, [active.data]);

  const open = async (m: SManga, from: Rect) => {
    try {
      const id = await upsert.mutateAsync({
        sourceId,
        sourceUrl: m.url,
        title: m.title,
        thumbnailUrl: m.thumbnail_url,
        memo: m.memo,
      });
      openManga({ id, thumbnailUrl: m.thumbnail_url }, from);
    } catch (e) {
      Logger.error('Browse', 'upsert failed', e);
      showToast('Could not open this manga');
    }
  };

  const problem = explain(active.error);

  return (
    <View style={styles.screen}>
      <TopBar title={typed === null ? (name ?? 'Browse') : undefined}>
        {typed !== null && (
          <SearchField label="Search" value={typed} onChangeText={setTyped} autoFocus style={styles.search} />
        )}
        <IconButton
          icon={typed === null ? MagnifyingGlass : X}
          label={typed === null ? 'Search' : 'Close search'}
          onPress={() => setTyped(typed === null ? '' : null)}
        />
        <IconButton
          icon={SlidersHorizontal}
          label={filters.length > 0 ? 'Filters, on' : 'Filters'}
          dot={filters.length > 0}
          onPress={() => setFiltersOpen(true)}
        />
      </TopBar>

      {!searching && typed === null && (
        <View style={styles.feeds}>
          <Segmented label="Order" options={FEEDS} value={feed} onChange={setFeed} />
        </View>
      )}
      {filters.length > 0 && (
        <Banner message="Showing filtered results">
          <Button label="Clear" kind="plain" compact onPress={() => setFilters([])} />
        </Banner>
      )}

      {active.isLoading ? (
        <CoverGridSkeleton columns={grid.columns} width={grid.coverWidth} />
      ) : active.isError && mangas.length === 0 ? (
        <EmptyState
          icon={WarningCircle}
          {...problem}
          action={{ label: 'Try again', onPress: () => active.refetch(), loading: active.isFetching }}
        />
      ) : (
        <FlashList
          key={searching ? `search ${query}` : feed}
          data={mangas}
          extraData={libraryUrls}
          keyExtractor={(item) => item.url}
          numColumns={grid.columns}
          renderItem={({ item }) => (
            <CoverCard
              title={item.title}
              uri={item.thumbnail_url}
              width={grid.coverWidth}
              badge={libraryUrls?.has(item.url) ? 'In library' : undefined}
              onPress={(from) => open(item, from)}
            />
          )}
          onEndReached={() => {
            if (active.hasNextPage && !active.isFetchingNextPage) active.fetchNextPage();
          }}
          onEndReachedThreshold={0.8}
          keyboardShouldPersistTaps="handled"
          ListFooterComponent={
            active.isFetchingNextPage ? <ActivityIndicator color={color.paper} style={styles.more} /> : null
          }
          ListEmptyComponent={
            <EmptyState
              title={searching ? 'No results' : 'Nothing here'}
              message={searching ? 'Try another title, or fewer filters.' : 'This source returned an empty list.'}
            />
          }
          contentContainerStyle={{ ...grid.padding, paddingTop: space.xs, paddingBottom }}
        />
      )}

      <FilterSheet
        visible={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={sourceFilters?.filters ?? []}
        applied={filters}
        isLoading={filtersLoading}
        onApply={setFilters}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  search: { flex: 1000 },
  feeds: { paddingHorizontal: space.md, paddingBottom: space.md },
  more: { padding: space.xl },
});
