import { useEffect, useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CaretRight, MagnifyingGlass } from '@icons';
import { color, COVER_RATIO, space } from '@theme';
import { Banner, Bone, Button, EmptyState, Press, SearchField, SectionTitle, Skeleton, Text, TopBar } from '@ui';
import { CoverCard } from '@components/CoverCard';
import { useOpenManga, type Rect } from '@components/CoverFlight';
import { useOpenFromSource } from '@components/useOpenFromSource';
import { useEnabledSources } from '@queries/extensions';
import { useLibraryManga } from '@queries/manga';
import { useSearchEverywhere } from '@queries/sources';
import { plural } from '@utils/format';
import { matchesSearch } from '@utils/titleMatch';

/** Longer than in one source, because every pause asks all of them. */
const TYPING_PAUSE = 700;
const SHORTEST = 2;
const COVER_WIDTH = 104;

interface Entry {
  key: string;
  title: string;
  uri: string | null | undefined;
  sourceId: string;
  badge?: string;
  open: (from: Rect) => void;
}

function CoverRow({ entries }: { entries: Entry[] }) {
  return (
    <FlatList
      horizontal
      data={entries}
      keyExtractor={(entry) => entry.key}
      renderItem={({ item }) => (
        <CoverCard title={item.title} uri={item.uri} sourceId={item.sourceId} width={COVER_WIDTH} badge={item.badge} onPress={item.open} />
      )}
      initialNumToRender={5}
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.row}
    />
  );
}

export default function SearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { q = '' } = useLocalSearchParams<{ q?: string }>();
  const openManga = useOpenManga();
  const openFromSource = useOpenFromSource();

  const [typed, setTyped] = useState(q);
  const [query, setQuery] = useState(q.trim());
  useEffect(() => {
    const text = typed.trim();
    const timer = setTimeout(() => setQuery(text.length >= SHORTEST ? text : ''), text ? TYPING_PAUSE : 0);
    return () => clearTimeout(timer);
  }, [typed]);

  const { data: library } = useLibraryManga();
  const { data: sources } = useEnabledSources();
  const { found, empty, failed, searching, retry } = useSearchEverywhere(sources, query);

  const mine = useMemo<Entry[]>(
    () =>
      (library ?? [])
        .filter((m) => matchesSearch(m, typed))
        .map((m) => ({ key: String(m.id), title: m.title, uri: m.thumbnailUrl, sourceId: m.sourceId, open: (from) => openManga(m, from) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `openManga` is new on every render
    [library, typed],
  );
  const saved = useMemo(() => new Set((library ?? []).map((m) => `${m.sourceId} ${m.sourceUrl}`)), [library]);

  const waiting = typed.trim().length >= SHORTEST && typed.trim() !== query;
  const nothing = query && !waiting && searching === 0 && found.length === 0 && mine.length === 0;

  return (
    <View style={styles.screen}>
      <TopBar>
        <SearchField
          label="Title or author"
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={() => setQuery(typed.trim())}
          autoFocus={!q}
          style={styles.field}
        />
      </TopBar>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + space.xl }}
      >
        {mine.length > 0 && (
          <View>
            <SectionTitle title="In your library" count={mine.length} />
            <CoverRow entries={mine} />
          </View>
        )}

        {found.map(({ source, mangas }) => (
          <View key={source.id}>
            <Press
              sink={0.98}
              accessibilityLabel={`All results from ${source.name}, ${source.lang.toUpperCase()}`}
              onPress={() =>
                router.push({
                  pathname: '/search/[sourceId]',
                  params: { sourceId: source.id, name: source.name, query },
                })
              }
              style={styles.source}
            >
              <Text variant="heading" numberOfLines={1} style={styles.name}>
                {source.name}
              </Text>
              <Text variant="caption" tone="faint" style={styles.lang}>
                {source.lang.toUpperCase()}
              </Text>
              <CaretRight size={18} color={color.faint} />
            </Press>
            <CoverRow
              entries={mangas.map((m) => ({
                key: m.url,
                title: m.title,
                uri: m.thumbnail_url,
                sourceId: source.id,
                badge: saved.has(`${source.id} ${m.url}`) ? 'In library' : undefined,
                open: (from) => openFromSource(source.id, m, from),
              }))}
            />
          </View>
        ))}

        {searching > 0 && (
          <View>
            <Text variant="caption" tone="muted" accessibilityLiveRegion="polite" style={styles.note}>
              {`Searching ${plural(searching, found.length + empty.length > 0 ? 'more source' : 'source')}`}
            </Text>
            <Skeleton style={styles.bones}>
              {Array.from({ length: 4 }, (_, i) => (
                <Bone key={i} width={COVER_WIDTH} height={COVER_WIDTH * COVER_RATIO} />
              ))}
            </Skeleton>
          </View>
        )}

        {nothing && failed.length < sources.length && (
          <EmptyState icon={MagnifyingGlass} title="No results" message="Try fewer words, or the title in another language." />
        )}
        {failed.length > 0 && searching === 0 && (
          <Banner message={`Could not search ${failed.map((s) => s.name).join(', ')}.`}>
            <Button label="Retry" kind="plain" compact onPress={retry} />
          </Banner>
        )}
        {found.length > 0 && empty.length > 0 && searching === 0 && (
          <Text variant="caption" tone="faint" style={styles.note}>
            {`Nothing in ${empty.map((s) => s.name).join(', ')}.`}
          </Text>
        )}

        {sources.length === 0 ? (
          <EmptyState
            icon={MagnifyingGlass}
            title="Only your library is searched"
            message="Turn on a source to look for new manga too."
            action={{ label: 'Choose sources', onPress: () => router.push('/extensions') }}
          />
        ) : (
          !typed.trim() && (
            <EmptyState
              icon={MagnifyingGlass}
              title="Search everywhere"
              message={`Looks through your library and ${plural(sources.length, 'source')} at once.`}
            />
          )
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  field: { flex: 1000, marginRight: space.sm },
  row: { paddingHorizontal: space.lg - space.gutter / 2, paddingTop: space.xs },
  source: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.sm },
  name: { flexShrink: 1 },
  lang: { flex: 1 },
  note: { paddingHorizontal: space.lg, paddingVertical: space.md },
  bones: { flexDirection: 'row', gap: space.gutter, paddingHorizontal: space.lg, overflow: 'hidden' },
});
