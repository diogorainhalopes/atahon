import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CaretDown, CaretRight, DownloadSimple, Trash, X } from '@icons';
import { color, listMotion, space } from '@theme';
import { Banner, Cover, Dialog, EmptyState, IconButton, ListRow, ProgressBar, RowsSkeleton, Text, TopBar } from '@ui';
import { useChapterDownloadInfo } from '@hooks/useChapterDownloadInfo';
import { useTotalDownloadsSize } from '@hooks/useTotalDownloadsSize';
import {
  useActiveDownloads,
  useClearCompletedDownloads,
  useCompletedDownloads,
  useDeleteDownload,
  useDeleteMangaDownloads,
} from '@queries/downloads';
import { useDownloadStore } from '@stores/downloadStore';
import { formatSize, plural } from '@utils/format';

interface ChapterEntry {
  chapterId: number;
  mangaId: number;
  chapterName: string;
  done: boolean;
}

interface MangaGroup {
  mangaId: number;
  title: string;
  sourceId: string;
  thumbnailUrl: string | null;
  chapters: ChapterEntry[];
}

type Item = { key: string; group: MangaGroup } | { key: string; chapter: ChapterEntry };
/** What a dialog is asking about: one manga, or everything that is finished. */
type Deleting = MangaGroup | 'all' | null;

const NONE: never[] = [];

function ChapterItem({ chapter, onDelete }: { chapter: ChapterEntry; onDelete: () => void }) {
  const { info } = useChapterDownloadInfo(chapter.mangaId, chapter.chapterId, chapter.done);
  const progress = useDownloadStore((s) => s.queue.find((q) => q.chapterId === chapter.chapterId)?.progress ?? 0);
  const failed = useDownloadStore((s) => s.queue.find((q) => q.chapterId === chapter.chapterId)?.status === 'error');
  const quality = info?.isCompressed ? `${info.quality ?? 'Reduced'} quality` : 'Original quality';

  return (
    <Animated.View exiting={listMotion.exiting}>
      <View style={styles.chapter}>
        <View style={styles.chapterText}>
          <Text numberOfLines={1}>{chapter.chapterName}</Text>
          {chapter.done
            ? info && (
                <Text variant="caption" tone="faint">
                  {formatSize(info.sizeBytes)} · {quality}
                </Text>
              )
            : (failed && (
                <Text variant="caption" tone="danger">
                  Could not be downloaded
                </Text>
              )) || <ProgressBar value={progress} />}
        </View>
        <IconButton
          icon={chapter.done ? Trash : X}
          tint={color.faint}
          label={`${chapter.done ? 'Delete' : 'Cancel'} ${chapter.chapterName}`}
          onPress={onDelete}
        />
      </View>
    </Animated.View>
  );
}

export default function DownloadsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { data: active, isLoading: activeLoading } = useActiveDownloads();
  const { data: completed, isLoading: completedLoading } = useCompletedDownloads();
  const waitingForWifi = useDownloadStore((s) => s.waitingForWifi);
  const deleteOne = useDeleteDownload();
  const deleteManga = useDeleteMangaDownloads();
  const clearAll = useClearCompletedDownloads();
  const [closed, setClosed] = useState<Set<number>>(new Set());
  const [deleting, setDeleting] = useState<Deleting>(null);

  const { totalSize } = useTotalDownloadsSize(completed ?? NONE);

  const groups = useMemo(() => {
    const byManga = new Map<number, MangaGroup>();
    const add = (row: { mangaId: number; mangaTitle: string; sourceId: string; thumbnailUrl: string | null; chapterId: number; chapterName: string }, done: boolean) => {
      const group = byManga.get(row.mangaId) ?? { mangaId: row.mangaId, title: row.mangaTitle, sourceId: row.sourceId, thumbnailUrl: row.thumbnailUrl, chapters: [] };
      group.chapters.push({ chapterId: row.chapterId, mangaId: row.mangaId, chapterName: row.chapterName, done });
      byManga.set(row.mangaId, group);
    };
    active?.forEach((row) => add(row, false));
    completed?.forEach((row) => add(row, true));
    return [...byManga.values()];
  }, [active, completed]);

  const items = groups.flatMap<Item>((group) => [
    { key: `manga-${group.mangaId}`, group },
    ...(closed.has(group.mangaId) ? [] : group.chapters.map((chapter) => ({ key: String(chapter.chapterId), chapter }))),
  ]);

  const toggle = (id: number) =>
    setClosed((before) => {
      const after = new Set(before);
      if (!after.delete(id)) after.add(id);
      return after;
    });

  const confirmDelete = () => {
    const done = { onSettled: () => setDeleting(null) };
    if (deleting === 'all') clearAll.mutate(undefined, done);
    else if (deleting) deleteManga.mutate(deleting.mangaId, done);
  };

  const renderItem = ({ item }: { item: Item }) => {
    if ('chapter' in item) {
      const { chapterId, mangaId } = item.chapter;
      return <ChapterItem chapter={item.chapter} onDelete={() => deleteOne.mutate({ chapterId, mangaId })} />;
    }
    const { group } = item;
    const isClosed = closed.has(group.mangaId);
    const Caret = isClosed ? CaretRight : CaretDown;
    return (
      <Animated.View exiting={listMotion.exiting} style={styles.group}>
        <ListRow
          leading={<Cover uri={group.thumbnailUrl} sourceId={group.sourceId} title={group.title} width={46} />}
          title={group.title}
          titleLines={2}
          subtitle={plural(group.chapters.length, 'chapter')}
          accessibilityLabel={`${group.title}, ${plural(group.chapters.length, 'chapter')}, ${isClosed ? 'closed' : 'open'}`}
          onPress={() => toggle(group.mangaId)}
          trailing={
            <>
              <Caret size={18} color={color.faint} />
              <IconButton icon={Trash} label={`Delete all chapters of ${group.title}`} onPress={() => setDeleting(group)} />
            </>
          }
          style={styles.groupRow}
        />
      </Animated.View>
    );
  };

  return (
    <View style={styles.screen}>
      <TopBar title="Downloads">
        {!!completed?.length && <IconButton icon={Trash} label="Delete finished downloads" onPress={() => setDeleting('all')} />}
      </TopBar>
      {waitingForWifi && <Banner message="Downloads continue when you are on Wi-Fi." />}
      {activeLoading || completedLoading ? (
        <RowsSkeleton />
      ) : (
        <Animated.FlatList
          data={items}
          keyExtractor={(item) => item.key}
          renderItem={renderItem}
          itemLayoutAnimation={listMotion.layout}
          ListHeaderComponent={
            completed?.length ? (
              <View style={styles.total}>
                <Text variant="display">{formatSize(totalSize)}</Text>
                <Text tone="muted">{plural(completed.length, 'chapter')} ready to read offline</Text>
              </View>
            ) : null
          }
          ListEmptyComponent={
            <EmptyState
              icon={DownloadSimple}
              title="Nothing downloaded"
              message="Open a manga and tap the arrow next to a chapter to read it without a connection."
              action={{ label: 'Go to library', onPress: () => router.navigate('/library') }}
            />
          }
          contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + space.xl }}
        />
      )}
      <Dialog
        visible={deleting !== null}
        onClose={() => setDeleting(null)}
        title={deleting === 'all' ? 'Delete finished downloads?' : 'Delete these downloads?'}
        message={
          deleting === 'all'
            ? `${plural(completed?.length ?? 0, 'chapter')} are removed from this device. You can download them again.`
            : deleting
              ? `${plural(deleting.chapters.length, 'chapter')} of ${deleting.title} leave this device. You can download them again.`
              : undefined
        }
        confirm={{
          label: 'Delete',
          kind: 'danger',
          loading: clearAll.isPending || deleteManga.isPending,
          onPress: confirmDelete,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  total: { paddingHorizontal: space.lg, paddingTop: space.sm },
  group: { paddingTop: space.lg },
  groupRow: { paddingRight: space.xs },
  chapter: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: 78, paddingRight: space.xs },
  chapterText: { flex: 1, gap: 2 },
});
