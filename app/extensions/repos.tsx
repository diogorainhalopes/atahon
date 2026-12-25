import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ClipboardText, Trash } from 'phosphor-react-native';
import { color, space } from '@theme';
import { Button, Dialog, IconButton, RowsSkeleton, SectionTitle, SwitchRow, Text, TextField, TopBar } from '@ui';
import type { ExtensionRepo } from '@db/schema';
import { useAddRepo, useRemoveRepo, useRepos, useToggleRepo } from '@queries/extensions';

export default function ReposScreen() {
  const insets = useSafeAreaInsets();
  const { data: repos } = useRepos();
  const add = useAddRepo();
  const toggle = useToggleRepo();
  const remove = useRemoveRepo();
  const [url, setUrl] = useState('');
  const [removing, setRemoving] = useState<ExtensionRepo | null>(null);

  const change = (text: string) => {
    setUrl(text);
    add.reset();
  };
  const save = () => {
    if (url.trim()) add.mutate(url.trim(), { onSuccess: () => setUrl('') });
  };

  return (
    <View style={styles.screen}>
      <TopBar title="Repositories" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}>
        <View style={styles.add}>
          <Text tone="muted">
            A repository is a list of extensions. Only add one you trust, because extensions run as part of Atahon.
          </Text>
          <TextField
            label="Repository address"
            value={url}
            onChangeText={change}
            error={add.error?.message}
            keyboardType="url"
            returnKeyType="done"
            onSubmitEditing={save}
            trailing={
              <IconButton icon={ClipboardText} label="Paste" onPress={async () => change((await Clipboard.getStringAsync()).trim())} />
            }
          />
          <Button label="Add repository" disabled={!url.trim()} loading={add.isPending} onPress={save} />
        </View>
        {!repos ? (
          <RowsSkeleton rows={2} />
        ) : (
          repos.length > 0 && <SectionTitle title="Added" count={repos.length} />
        )}
        {repos?.map((repo) => (
          <View key={repo.id} style={styles.repo}>
            <View style={styles.fill}>
              <SwitchRow
                label={repo.name}
                hint={repo.url}
                value={repo.enabled}
                onChange={(enabled) => toggle.mutate({ id: repo.id, enabled })}
              />
            </View>
            <IconButton icon={Trash} label={`Remove ${repo.name}`} tint={color.muted} onPress={() => setRemoving(repo)} />
          </View>
        ))}
      </ScrollView>
      <Dialog
        visible={removing !== null}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing?.name}?`}
        message="Extensions you installed from it stay, but they no longer get updates."
        confirm={{
          label: 'Remove',
          kind: 'danger',
          loading: remove.isPending,
          onPress: () => removing && remove.mutate(removing.id, { onSettled: () => setRemoving(null) }),
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  fill: { flex: 1 },
  add: { gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  repo: { flexDirection: 'row', alignItems: 'center', paddingRight: space.xs },
});
