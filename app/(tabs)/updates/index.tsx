import { RefreshControl, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Bell } from '@icons';
import { color, radius } from '@theme';
import { Cover, EmptyState, ListRow, RowsSkeleton, showToast, TabHeader } from '@ui';
import { DayList } from '@components/DayList';
import { useRefreshOnFocus } from '@hooks/useRefreshOnFocus';
import { useLibraryUpdates, useUpdateLibrary } from '@queries/manga';
import { describeUpdate } from '@/library/updateLibrary';
import type { UpdateEntry } from '@db/queries/manga';
import { shortChapter } from '@utils/chapterTitle';

export default function UpdatesScreen() {
  const router = useRouter();
  const { data: updates, refetch, hasNextPage, isFetching, fetchNextPage } = useLibraryUpdates();
  const updateLibrary = useUpdateLibrary();
  useRefreshOnFocus(refetch);

  const check = () =>
    updateLibrary.mutate(undefined, {
      onSuccess: (update) => showToast(describeUpdate(update)),
      onError: () => showToast('Could not check for new chapters'),
    });

  const renderEntry = (entry: UpdateEntry) => {
    const chapter = shortChapter(entry.chapterName, entry.chapterNumber);
    return (
      <ListRow
        leading={<Cover uri={entry.thumbnailUrl} sourceId={entry.sourceId} title={entry.mangaTitle} width={46} />}
        title={entry.mangaTitle}
        subtitle={entry.scanlator ? `${chapter} · ${entry.scanlator}` : chapter}
        dimmed={entry.read}
        trailing={!entry.read && <View style={styles.dot} />}
        accessibilityLabel={`${entry.mangaTitle}, ${chapter}, ${entry.read ? 'read' : 'unread'}`}
        onPress={() =>
          router.push({
            pathname: '/manga/[mangaId]/reader/[chapterId]',
            params: { mangaId: entry.mangaId, chapterId: entry.chapterId },
          })
        }
      />
    );
  };

  return (
    <View style={styles.screen}>
      <TabHeader title="Updates" />
      {updates ? (
        <DayList
          entries={updates}
          at={(entry) => entry.uploadDate ?? entry.createdAt}
          keyOf={(entry) => entry.chapterId}
          renderEntry={renderEntry}
          onEndReached={() => hasNextPage && !isFetching && fetchNextPage()}
          refreshControl={
            <RefreshControl
              refreshing={updateLibrary.isPending}
              onRefresh={check}
              colors={[color.onPaper]}
              progressBackgroundColor={color.accent}
            />
          }
          empty={
            <EmptyState
              icon={Bell}
              title="Nothing new yet"
              message="New chapters of the manga in your library appear here."
              action={{ label: 'Check now', onPress: check, loading: updateLibrary.isPending }}
            />
          }
        />
      ) : (
        <RowsSkeleton />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  dot: { width: 8, height: 8, borderRadius: radius.full, backgroundColor: color.accent },
});
