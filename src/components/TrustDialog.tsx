import { Dialog } from '@ui';
import type { ExtensionInfo } from '@/types/extensions';

export interface TrustRequest {
  extension: Pick<ExtensionInfo, 'name'>;
  signer: string;
}

interface TrustDialogProps<T extends TrustRequest> {
  request: T | null;
  confirmLabel: string;
  loading?: boolean;
  onTrust: (request: T) => void;
  onClose: () => void;
}

/** Only for an extension that no repository vouches for. The others are trusted along with their repository. */
export function TrustDialog<T extends TrustRequest>({ request, confirmLabel, loading, onTrust, onClose }: TrustDialogProps<T>) {
  return (
    <Dialog
      visible={request !== null}
      onClose={onClose}
      title={`Do you know where ${request?.extension.name} comes from?`}
      message="Atahon cannot confirm who made it. An extension can see everything in Atahon, so only use one from people you trust."
      confirm={{ label: confirmLabel, loading, onPress: () => request && onTrust(request) }}
    />
  );
}
