import { useEffect, useRef, useState } from 'react';

/**
 * Keeps something on screen while it animates out. `content` is what was last shown, so a dialog
 * does not go blank when the state behind it is cleared at the moment it closes.
 */
export function useMounted<T>(visible: boolean, content: T) {
  const [mounted, setMounted] = useState(visible);
  const last = useRef(content);
  if (visible) last.current = content;

  useEffect(() => {
    if (visible) setMounted(true);
  }, [visible]);

  return { mounted: mounted || visible, unmount: () => setMounted(false), content: last.current };
}
