import { StyleSheet, View } from 'react-native';
import { space } from '@theme';
import { Dialog, Text } from '@ui';
import type { ExtensionInfo } from '@/types/extensions';
import { compareSigner, formatSigner } from '@utils/signer';

export interface TrustRequest {
  extension: ExtensionInfo;
  signer: string;
  /** Missing when no repository offers the extension any more. */
  repoName?: string;
}

interface TrustDialogProps {
  request: TrustRequest | null;
  confirmLabel: string;
  loading?: boolean;
  /** `name` is what to remember the signer by. */
  onTrust: (request: TrustRequest, name: string) => void;
  onClose: () => void;
}

const VERDICT = {
  same: 'This is the key that the repository publishes.',
  different: 'The repository publishes a different key. Uninstall this extension unless you know who signed it.',
  unknown: 'No repository publishes a key for it, so Atahon cannot confirm who this is.',
};

/** Asked once for each signer, before any of its code runs. */
export function TrustDialog({ request, confirmLabel, loading, onTrust, onClose }: TrustDialogProps) {
  const extension = request?.extension;
  const verdict = compareSigner(request?.signer ?? '', extension?.signingKey);
  // The name of a repository says nothing about a key that is not its own.
  const repoName = verdict === 'different' ? undefined : request?.repoName;
  return (
    <Dialog
      visible={request !== null}
      onClose={onClose}
      title={`Trust ${repoName ?? 'this signer'}?`}
      message={
        `You have not trusted whoever signed ${extension?.name} yet. Extensions run as part of Atahon and can do anything ` +
        'it can. This covers every extension with the same signer.'
      }
      confirm={{
        label: confirmLabel,
        kind: verdict === 'different' ? 'danger' : 'solid',
        loading,
        onPress: () => request && onTrust(request, repoName ?? request.extension.name),
      }}
    >
      {request && (
        <View style={styles.facts}>
          {!!extension?.repoUrl && <Fact label="Repository" value={extension.repoUrl} />}
          <Fact label="Signer" value={formatSigner(request.signer)} />
          <Text variant="caption" tone="muted">
            {VERDICT[verdict]}
          </Text>
        </View>
      )}
    </Dialog>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
      <Text variant="caption">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ facts: { gap: space.sm } });
