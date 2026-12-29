import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ClockCounterClockwise, Trash, X } from '@icons';
import { color } from '@theme';
import { Cover, Dialog, EmptyState, IconButton, ListRow, RowsSkeleton, TabHeader } from '@ui';
import { DayList } from '@components/DayList';
import { useRefreshOnFocus } from '@hooks/useRefreshOnFocus';
import { useClearAllHistory, useDeleteHistoryEntry, useReadingHistory } from '@queries/history';
import type { HistoryEntry } from '@db/queries/reader';
import { shortChapter } from '@utils/chapterTitle';
import { formatTime } from '@utils/format';

export default function HistoryScreen() {
  const router = useRouter();
  const { data: entries, refetch, hasNextPage, isFetching, fetchNextPage } = useReadingHistory();
  const remove = useDeleteHistoryEntry();
  const clear = useClearAllHistory();
  const [clearing, setClearing] = useState(false);
  useRefreshOnFocus(refetch);

  const renderEntry = (entry: HistoryEntry) => (
    <ListRow
      leading={<Cover uri={entry.thumbnailUrl} sourceId={entry.sourceId} title={entry.mangaTitle} width={46} />}
      title={entry.mangaTitle}
      subtitle={`${shortChapter(entry.chapterName, entry.chapterNumber)} · ${formatTime(entry.readAt)}`}
      trailing={
        <IconButton
          icon={X}
          label={`Remove ${entry.mangaTitle} from history`}
          tint={color.faint}
          onPress={() => remove.mutate(entry.historyId)}
        />
      }
      onPress={() =>
        router.push({
          pathname: '/manga/[mangaId]/reader/[chapterId]',
          params: { mangaId: entry.mangaId, chapterId: entry.chapterId },
        })
      }
      style={styles.row}
    />
  );

  return (
    <View style={styles.screen}>
      <TabHeader title="History">
        {!!entries?.length && <IconButton icon={Trash} label="Clear history" onPress={() => setClearing(true)} />}
      </TabHeader>
      {entries ? (
        <DayList
          entries={entries}
          at={(entry) => entry.readAt}
          keyOf={(entry) => entry.historyId}
          renderEntry={renderEntry}
          onEndReached={() => hasNextPage && !isFetching && fetchNextPage()}
          empty={
            <EmptyState
              icon={ClockCounterClockwise}
              title="No history yet"
              message="The chapters you read appear here, so you can find your way back."
              action={{ label: 'Go to library', onPress: () => router.navigate('/library') }}
            />
          }
        />
      ) : (
        <RowsSkeleton />
      )}
      <Dialog
        visible={clearing}
        onClose={() => setClearing(false)}
        title="Clear history?"
        message="The list of what you read is deleted. Your library and reading progress are kept."
        confirm={{
          label: 'Clear',
          kind: 'danger',
          loading: clear.isPending,
          onPress: () => clear.mutate(undefined, { onSettled: () => setClearing(false) }),
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  row: { paddingRight: 4 },
});
