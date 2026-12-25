import { useMemo } from 'react';
import { type RefreshControlProps } from 'react-native';
import Animated from 'react-native-reanimated';
import { listMotion } from '@theme';
import { SectionTitle } from '@ui';
import { groupByDay } from '@utils/format';
import { useTabBarSpace } from './TabBar';

type Item<T> = { key: string; day: string } | { key: string; entry: T };

interface DayListProps<T> {
  entries: T[];
  at: (entry: T) => number;
  keyOf: (entry: T) => number;
  renderEntry: (entry: T) => React.ReactElement;
  empty: React.ReactElement;
  onEndReached: () => void;
  refreshControl?: React.ReactElement<RefreshControlProps>;
}

/** Entries under the day they happened. Rows close the gap when one is removed. */
export function DayList<T>({ entries, at, keyOf, renderEntry, empty, onEndReached, refreshControl }: DayListProps<T>) {
  const paddingBottom = useTabBarSpace();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `at` and `keyOf` only read a field
  const items = useMemo<Item<T>[]>(() => groupByDay(entries, at).flatMap((day) => [
    { key: day.title, day: day.title },
    ...day.data.map((entry) => ({ key: String(keyOf(entry)), entry })),
  ]), [entries]);

  return (
    <Animated.FlatList
      data={items}
      keyExtractor={(item) => item.key}
      renderItem={({ item }) => ('day' in item ? <SectionTitle title={item.day} /> : renderEntry(item.entry))}
      itemLayoutAnimation={listMotion.layout}
      ListEmptyComponent={empty}
      onEndReached={onEndReached}
      onEndReachedThreshold={5}
      refreshControl={refreshControl}
      contentContainerStyle={{ flexGrow: 1, paddingBottom }}
    />
  );
}
