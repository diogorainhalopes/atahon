import { useMemo } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Compass, MagnifyingGlass, PuzzlePiece } from '@icons';
import { color } from '@theme';
import { EmptyState, IconButton, ListRow, RowsSkeleton, TabHeader } from '@ui';
import { SourceIcon } from '@components/SourceIcon';
import { useTabBarSpace } from '@components/TabBar';
import { useInstalledExtensions, useMergedExtensions, useRepos } from '@queries/extensions';
import { useSourceStore } from '@stores/sourceStore';

const NO_REPOS: never[] = [];

export default function BrowseScreen() {
  const router = useRouter();
  const paddingBottom = useTabBarSpace();
  const { data: extensions, isLoading } = useInstalledExtensions();
  const { data: repos = NO_REPOS } = useRepos();
  const { data: merged } = useMergedExtensions(repos);
  const enabledIds = useSourceStore((s) => s.enabledSourceIds);

  const icons = useMemo(() => new Map(merged.map((ext) => [ext.pkgName, ext.iconUrl])), [merged]);
  const sources = useMemo(
    () => (extensions ?? []).flatMap((ext) => ext.sources.map((source) => ({ source, pkgName: ext.pkgName }))),
    [extensions],
  );
  const enabled = sources.filter(({ source }) => enabledIds.includes(source.id));

  return (
    <View style={styles.screen}>
      <TabHeader title="Browse">
        <IconButton icon={MagnifyingGlass} label="Search" onPress={() => router.push('/search')} />
        <IconButton icon={PuzzlePiece} label="Extensions" onPress={() => router.push('/extensions')} />
      </TabHeader>
      {isLoading ? (
        <RowsSkeleton />
      ) : (
        <FlatList
          data={enabled}
          keyExtractor={({ source }) => source.id}
          renderItem={({ item: { source, pkgName } }) => (
            <ListRow
              leading={<SourceIcon name={source.name} uri={icons.get(pkgName)} />}
              title={source.name}
              subtitle={source.lang.toUpperCase()}
              opens
              onPress={() =>
                router.push({ pathname: '/browse/[sourceId]', params: { sourceId: source.id, name: source.name } })
              }
            />
          )}
          ListEmptyComponent={
            sources.length === 0 ? (
              <EmptyState
                icon={Compass}
                title="Nowhere to browse yet"
                message="Extensions connect Atahon to the sites you read on. Install one to start."
                action={{ label: 'Get extensions', onPress: () => router.push('/extensions') }}
              />
            ) : (
              <EmptyState
                icon={Compass}
                title="Every source is off"
                message="Your extensions are installed, but none of their sources are turned on."
                action={{ label: 'Choose sources', onPress: () => router.push('/extensions') }}
              />
            )
          }
          contentContainerStyle={{ flexGrow: 1, paddingBottom }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: color.ink } });
