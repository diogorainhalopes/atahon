import type { SManga } from '@/types/extensions';
import { showToast } from '@ui';
import { useUpsertBrowseManga } from '@queries/sources';
import { Logger } from '@utils/logger';
import { useOpenManga, type Rect } from './CoverFlight';

/** Opens a manga that a source listed. It is saved first, because the manga screen reads from the database. */
export function useOpenFromSource() {
  const openManga = useOpenManga();
  const upsert = useUpsertBrowseManga();

  return async (sourceId: string, m: SManga, from: Rect) => {
    try {
      const id = await upsert.mutateAsync({
        sourceId,
        sourceUrl: m.url,
        title: m.title,
        thumbnailUrl: m.thumbnail_url,
        memo: m.memo,
      });
      openManga({ id, thumbnailUrl: m.thumbnail_url }, from);
    } catch (e) {
      Logger.error('Browse', 'upsert failed', e);
      showToast('Could not open this manga');
    }
  };
}
