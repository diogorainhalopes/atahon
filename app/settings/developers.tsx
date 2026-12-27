import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TrustedSigner } from 'extension-bridge';
import { Trash } from '@icons';
import { color, space } from '@theme';
import { Dialog, EmptyState, IconButton, ListRow, RowsSkeleton, TopBar } from '@ui';
import { useInstalledExtensions, useRevokeSigner, useTrustedSigners } from '@queries/extensions';
import { plural } from '@utils/format';
import { formatSigner } from '@utils/signer';

export default function DevelopersScreen() {
  const insets = useSafeAreaInsets();
  const { data: signers } = useTrustedSigners();
  const { data: extensions = [] } = useInstalledExtensions();
  const revoke = useRevokeSigner();
  const [removing, setRemoving] = useState<TrustedSigner | null>(null);
  const affected = extensions.filter((e) => e.signer === removing?.signer).length;

  return (
    <View style={styles.screen}>
      <TopBar title="Trusted developers" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}>
        {!signers ? (
          <RowsSkeleton rows={2} />
        ) : signers.length === 0 ? (
          <EmptyState title="Nobody yet" message="When you install an extension, whoever made it is added here." />
        ) : (
          signers.map((s) => (
            <ListRow
              key={s.signer}
              title={s.name}
              subtitle={formatSigner(s.signer)}
              subtitleLines={3}
              trailing={
                <IconButton icon={Trash} label={`Stop trusting ${s.name}`} tint={color.muted} onPress={() => setRemoving(s)} />
              }
            />
          ))
        )}
      </ScrollView>
      <Dialog
        visible={removing !== null}
        onClose={() => setRemoving(null)}
        title={`Stop trusting ${removing?.name}?`}
        message={
          affected > 0
            ? `${plural(affected, 'extension')} from this developer will be off until you turn one back on. Your library stays.`
            : 'Installing one of its extensions trusts it again.'
        }
        confirm={{
          label: 'Stop trusting',
          kind: 'danger',
          loading: revoke.isPending,
          onPress: () => removing && revoke.mutate(removing.signer, { onSettled: () => setRemoving(null) }),
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: color.ink } });
