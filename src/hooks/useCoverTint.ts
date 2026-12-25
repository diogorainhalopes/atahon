import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { color } from '@theme';
import { tintFromBlurhash } from '@utils/coverTint';

const known = new Map<string, string>();

/** The colour of a cover, for the controls on that manga's screen. Paper until it is known, purple if there is none. */
export function useCoverTint(uri: string | null | undefined): string {
  const [found, setFound] = useState<{ uri: string; tint: string } | null>(null);

  useEffect(() => {
    if (!uri || known.has(uri)) return;
    let current = true;
    Image.generateBlurhashAsync(uri, [4, 3])
      .then((hash) => {
        const tint = (hash && tintFromBlurhash(hash)) || color.accent;
        known.set(uri, tint);
        if (current) setFound({ uri, tint });
      })
      // A cover that does not load has no colour. The screen works the same without one.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [uri]);

  if (!uri) return color.paper;
  return known.get(uri) ?? (found?.uri === uri ? found.tint : color.paper);
}
