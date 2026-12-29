import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { color } from '@theme';
import { useCoverSource } from './useCoverSource';
import { tintFromBlurhash } from '@utils/coverTint';

/** Plenty to find a colour. A whole cover can take seconds, and the screen shows no colour until then. */
const SMALL = { maxWidth: 48, maxHeight: 72 };

const known = new Map<string, string>();

/** The colour of a cover, for the controls on that manga's screen. Paper until it is known, purple if there is none. */
export function useCoverTint(uri: string | null | undefined, sourceId: string | undefined): string {
  const source = useCoverSource(uri, sourceId);
  const [found, setFound] = useState<{ uri: string; tint: string } | null>(null);

  useEffect(() => {
    if (!uri || !source || known.has(uri)) return;
    let current = true;
    Image.loadAsync(source, SMALL)
      .then((small) => Image.generateBlurhashAsync(small, [4, 3]).finally(() => small.release()))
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
  }, [uri, source]);

  if (!uri) return color.paper;
  return known.get(uri) ?? (found?.uri === uri ? found.tint : color.paper);
}
