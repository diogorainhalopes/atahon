import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PuzzlePiece, Trash } from 'phosphor-react-native';
import { color, space } from '@theme';
import { Button, Dialog, EmptyState, IconButton, RowsSkeleton, SectionTitle, SwitchRow, Text, TopBar } from '@ui';
import { SourceIcon } from '@components/SourceIcon';
import { useInstalledExtensions, useUninstallExtension } from '@queries/extensions';
import { useSourceStore } from '@stores/sourceStore';

export default function ExtensionScreen() {
  const { pkgName, iconUrl } = useLocalSearchParams<{ pkgName: string; iconUrl?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { data: extensions, isLoading } = useInstalledExtensions();
  const uninstall = useUninstallExtension();
  const { enabledSourceIds, enableSource, disableSource, enableAll, disableAll } = useSourceStore();
  const [removing, setRemoving] = useState(false);
  const extension = extensions?.find((e) => e.pkgName === pkgName);

  if (!extension) {
    return (
      <View style={styles.screen}>
        <TopBar />
        {isLoading ? (
          <RowsSkeleton />
        ) : (
          <EmptyState icon={PuzzlePiece} title="Not installed" message="This extension is no longer on this device." />
        )}
      </View>
    );
  }

  const ids = extension.sources.map((s) => s.id);
  const allOn = ids.every((id) => enabledSourceIds.includes(id));

  return (
    <View style={styles.screen}>
      <TopBar>
        <IconButton icon={Trash} label="Uninstall" onPress={() => setRemoving(true)} />
      </TopBar>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}>
        <View style={styles.intro}>
          <SourceIcon name={extension.name} uri={iconUrl} size={72} />
          <View style={styles.names}>
            <Text variant="title" accessibilityRole="header">
              {extension.name}
            </Text>
            <Text variant="caption" tone="muted">
              {extension.lang.toUpperCase()} · Version {extension.versionName}
            </Text>
          </View>
        </View>
        <View style={styles.listHeader}>
          <SectionTitle title="Sources" count={ids.length} />
          {ids.length > 1 && (
            <Button
              label={allOn ? 'Turn all off' : 'Turn all on'}
              kind="plain"
              compact
              onPress={() => (allOn ? disableAll(ids) : enableAll(ids))}
            />
          )}
        </View>
        {extension.sources.map((source) => (
          <SwitchRow
            key={source.id}
            label={source.name}
            hint={source.isNsfw ? `${source.lang.toUpperCase()} · 18+` : source.lang.toUpperCase()}
            value={enabledSourceIds.includes(source.id)}
            onChange={(on) => (on ? enableSource(source.id) : disableSource(source.id))}
          />
        ))}
      </ScrollView>
      <Dialog
        visible={removing}
        onClose={() => setRemoving(false)}
        title={`Uninstall ${extension.name}?`}
        message="Manga from it stay in your library, but only downloaded chapters can be read until you install it again."
        confirm={{
          label: 'Uninstall',
          kind: 'danger',
          loading: uninstall.isPending,
          onPress: () =>
            uninstall.mutate(pkgName, {
              onSuccess: () => {
                disableAll(ids);
                router.back();
              },
              onSettled: () => setRemoving(false),
            }),
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  intro: { flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.lg },
  names: { flex: 1, gap: space.xs },
  listHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingRight: space.xs },
});
