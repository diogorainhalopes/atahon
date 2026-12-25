import { useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';

/** Tabs stay mounted, so what changed while reading is only seen if it is asked for again. */
export function useRefreshOnFocus(refresh: () => void) {
  const first = useRef(true);
  const latest = useRef(refresh);
  latest.current = refresh;

  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      latest.current();
    }, []),
  );
}
