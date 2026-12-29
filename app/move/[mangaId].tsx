import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MagnifyingGlass, PuzzlePiece } from '@icons';
import { color, space } from '@theme';
import {
  Banner,
  Button,
  Cover,
  EmptyState,
  ListRow,
  RowsSkeleton,
  SearchField,
  Sheet,
  showToast,
  SwitchRow,
  Text,
  TopBar,
} from '@ui';
import type { Comparison } from '@/library/matchChapters';
import type { Chapter, Manga } from '@db/schema';
import { useDownloadCount } from '@queries/downloads';
import { useLibraryManga, useMangaChapters, useMangaDetail } from '@queries/manga';
import { useCandidates, useMoveToSource, type Candidate } from '@queries/move';
import { shortChapter } from '@utils/chapterTitle';
import { plural } from '@utils/format';
import { Logger } from '@utils/logger';

const TYPING_PAUSE = 700;
const NAMED = 5;

function describeNewest({ latest, ahead }: Comparison<Chapter>): string {
  if (latest === null) return 'No numbered chapters';
  const compared = ahead === 0 ? 'same as yours' : `${Math.abs(ahead)} ${ahead > 0 ? 'ahead' : 'behind'}`;
  return `Up to ch. ${latest}, ${compared}`;
}

function describeKept({ kept, lost }: Comparison<Chapter>): string | null {
  const read = kept.length + lost.length;
  if (read === 0) return null;
  return lost.length === 0 ? `Has all ${plural(read, 'chapter')} you read` : `Has ${kept.length} of ${plural(read, 'chapter')} you read`;
}

function describeCandidate({ failed, chapters, comparison }: Candidate): string {
  if (failed) return 'Its chapters could not be loaded';
  if (!chapters || !comparison) return 'Comparing chapters';
  if (chapters.length === 0) return 'Has no chapters';
  return [describeNewest(comparison), describeKept(comparison)].filter(Boolean).join('\n');
}

function nameSome(chapters: Chapter[]): string {
  const names = chapters.slice(0, NAMED).map((ch) => shortChapter(ch.name, ch.chapterNumber));
  const more = chapters.length - names.length;
  return names.join(', ') + (more > 0 ? ` and ${more} more` : '');
}

export default function MoveScreen() {
  const mangaId = Number(useLocalSearchParams<{ mangaId: string }>().mangaId);
  const { data: manga, isLoading } = useMangaDetail(mangaId);
  const { data: chapters } = useMangaChapters(mangaId);

  if (manga && chapters) return <FindElsewhere manga={manga} chapters={chapters} />;
  return (
    <View style={styles.screen}>
      <TopBar />
      {isLoading || manga ? <RowsSkeleton /> : <EmptyState title="This manga is gone" message="It is no longer on this device." />}
    </View>
  );
}

function FindElsewhere({ manga, chapters }: { manga: Manga; chapters: Chapter[] }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { from } = useLocalSearchParams<{ from?: string }>();

  const [typed, setTyped] = useState(manga.title);
  const [query, setQuery] = useState(manga.title);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed.trim()), TYPING_PAUSE);
    return () => clearTimeout(timer);
  }, [typed]);

  const { sources, candidates, searching, failed, retry } = useCandidates(manga, chapters, query);
  const [chosen, setChosen] = useState<Candidate | null>(null);

  const moved = (id: number, sourceName: string) => {
    setChosen(null);
    showToast(`Moved to ${sourceName}`);
    if (from === 'list') return router.back();
    // The screen of the old manga is still behind this one.
    router.dismissTo('/library');
    router.push({ pathname: '/manga/[mangaId]', params: { mangaId: id } });
  };

  return (
    <View style={styles.screen}>
      <TopBar title="Find on another source" />
      {sources.length === 0 ? (
        <EmptyState
          icon={PuzzlePiece}
          title="No other source to search"
          message="Install an extension or turn on another source, then come back."
          action={{ label: 'Choose sources', onPress: () => router.push('/extensions') }}
        />
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + space.xl }}
        >
          <SearchField label="Title" value={typed} onChangeText={setTyped} onSubmitEditing={() => setQuery(typed.trim())} style={styles.search} />
          {candidates.map((candidate) => (
            <ListRow
              key={`${candidate.source.id} ${candidate.found.url}`}
              leading={<Cover uri={candidate.found.thumbnail_url} sourceId={candidate.source.id} title={candidate.found.title} width={64} />}
              title={candidate.found.title}
              titleLines={2}
              subtitle={`${candidate.source.name} · ${candidate.source.lang.toUpperCase()}\n${describeCandidate(candidate)}`}
              subtitleLines={4}
              dimmed={candidate.failed || candidate.chapters?.length === 0}
              opens={!!candidate.chapters?.length}
              onPress={candidate.chapters?.length ? () => setChosen(candidate) : undefined}
            />
          ))}
          {searching > 0 && (
            <>
              <Text variant="caption" tone="muted" accessibilityLiveRegion="polite" style={styles.note}>
                {`Searching ${plural(searching, 'source')}`}
              </Text>
              <RowsSkeleton rows={2} />
            </>
          )}
          {searching === 0 && failed.length > 0 && (
            <Banner message={`Could not search ${failed.map((s) => s.name).join(', ')}.`}>
              <Button label="Retry" kind="plain" compact onPress={retry} />
            </Banner>
          )}
          {searching === 0 && candidates.length === 0 && failed.length < sources.length && (
            <EmptyState
              icon={MagnifyingGlass}
              title="Not found elsewhere"
              message="Sources can use another title. Change it above, for example to the original one."
            />
          )}
        </ScrollView>
      )}
      <Preview manga={manga} candidate={chosen} onClose={() => setChosen(null)} onMoved={moved} />
    </View>
  );
}

/** Says what a move would do, before it does anything. */
function Preview({
  manga,
  candidate,
  onClose,
  onMoved,
}: {
  manga: Manga;
  candidate: Candidate | null;
  onClose: () => void;
  onMoved: (id: number, sourceName: string) => void;
}) {
  const move = useMoveToSource();
  const { data: library } = useLibraryManga();
  const { data: downloads = 0 } = useDownloadCount([manga.id]);
  const [deleteDownloads, setDeleteDownloads] = useState(false);
  useEffect(() => {
    if (candidate) setDeleteDownloads(false);
  }, [candidate]);

  const { source, found, comparison } = candidate ?? {};
  const both = library?.some((m) => m.sourceId === source?.id && m.sourceUrl === found?.url);
  const confirm = () => {
    if (!candidate?.chapters) return;
    move.mutate(
      {
        mangaId: manga.id,
        sourceId: candidate.source.id,
        found: candidate.found,
        chapters: candidate.chapters,
        deleteDownloads: deleteDownloads && downloads > 0,
      },
      {
        onSuccess: (id) => onMoved(id, candidate.source.name),
        onError: (e) => Logger.error('Move', 'Moving failed:', e),
      },
    );
  };

  return (
    <Sheet
      visible={candidate !== null}
      onClose={onClose}
      title={`Move to ${source?.name ?? ''}?`}
      footer={
        <>
          <Button label="Cancel" kind="soft" onPress={onClose} style={styles.wide} />
          <Button label="Move" loading={move.isPending} onPress={confirm} style={styles.wide} />
        </>
      }
    >
      {comparison && (
        <View style={styles.preview}>
          <Text variant="strong">{found?.title}</Text>
          <Text>{`${describeNewest(comparison)}.`}</Text>
          {comparison.kept.length > 0 && <Text>{`${plural(comparison.kept.length, 'read chapter')} will be marked as read there.`}</Text>}
          {comparison.lost.length > 0 && (
            <Text>{`${plural(comparison.lost.length, 'read chapter')} cannot be matched: ${nameSome(comparison.lost)}.`}</Text>
          )}
          <Text tone="muted">Your history, buckets and smart downloads move too.</Text>
          {both && <Text tone="muted">You already have this one in your library. The progress of both is combined.</Text>}
          {downloads > 0 && (
            <SwitchRow
              flush
              label={`Delete ${plural(downloads, 'downloaded chapter')}`}
              hint="They belong to the old source. If you keep them, they stay under Downloads."
              value={deleteDownloads}
              onChange={setDeleteDownloads}
            />
          )}
          {move.isError && <Text tone="danger">Could not move this manga. Nothing was changed in your library.</Text>}
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  search: { marginHorizontal: space.lg, marginVertical: space.sm },
  note: { paddingHorizontal: space.lg, paddingTop: space.md },
  preview: { gap: space.md, paddingHorizontal: space.xl },
  wide: { flex: 1 },
});
