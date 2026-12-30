import { Dialog } from '@ui';
import type { ExtensionInfo } from '@/types/extensions';

export interface TrustRequest {
  extension: Pick<ExtensionInfo, 'name'>;
  signer: string;
  /** Set when someone else signed the extension on that device. */
  previousDevice?: string;
}

interface TrustDialogProps<T extends TrustRequest> {
  request: T | null;
  confirmLabel: string;
  loading?: boolean;
  onTrust: (request: T) => void;
  onClose: () => void;
}

/**
 * Only for an extension that no repository vouches for, or that changed hands since the other
 * device got it. The others are trusted along with their repository.
 */
export function TrustDialog<T extends TrustRequest>({ request, confirmLabel, loading, onTrust, onClose }: TrustDialogProps<T>) {
  return (
    <Dialog
      visible={request !== null}
      onClose={onClose}
      title={
        request?.previousDevice ? `Someone else signed ${request.extension.name}` : `Do you know where ${request?.extension.name} comes from?`
      }
      message={
        request?.previousDevice
          ? `This is not signed by the people behind the one on ${request.previousDevice}. It can be a copy by a stranger. An extension can see everything in Atahon, so only install it if you know why this changed.`
          : 'Atahon cannot confirm who made it. An extension can see everything in Atahon, so only use one from people you trust.'
      }
      confirm={{ label: confirmLabel, loading, onPress: () => request && onTrust(request) }}
    />
  );
}
