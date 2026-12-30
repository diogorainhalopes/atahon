import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ImageSource } from 'expo-image';
import { ExtensionBridge } from 'extension-bridge';
import { extensionKeys } from '@queries/extensionKeys';
import { coverHeaders, overHttps } from '@utils/coverHeaders';

/**
 * Where to load a cover from. Some sites refuse pictures that are requested without the headers their
 * source sends. Null when there is no cover.
 */
export function useCoverSource(uri: string | null | undefined, sourceId: string | undefined): ImageSource | null {
  const { data: source } = useQuery({
    queryKey: extensionKeys.installed(),
    queryFn: () => ExtensionBridge.getInstalledExtensions(),
    // Many covers use this at once, and none of them is a reason to read the extensions again.
    staleTime: Infinity,
    select: (extensions) => extensions.flatMap((ext) => ext.sources).find((s) => s.id === sourceId),
  });
  return useMemo(() => {
    if (!uri) return null;
    const address = overHttps(uri);
    return { uri: address, headers: source && coverHeaders(address, source) };
  }, [uri, source]);
}
