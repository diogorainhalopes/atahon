import { useEffect, useState } from 'react';
import { Dialog, SwitchRow } from '@ui';
import { useDownloadCount } from '@queries/downloads';
import { useRemoveFromLibrary } from '@queries/manga';
import { plural } from '@utils/format';

interface RemoveFromLibraryDialogProps {
  /** The manga to remove, or null to stay closed. */
  mangaIds: number[] | null;
  onClose: () => void;
  onRemoved?: () => void;
}

export function RemoveFromLibraryDialog({ mangaIds, onClose, onRemoved }: RemoveFromLibraryDialogProps) {
  const [deleteDownloads, setDeleteDownloads] = useState(false);
  const { data: downloads = 0 } = useDownloadCount(mangaIds ?? []);
  const remove = useRemoveFromLibrary();
  const count = mangaIds?.length ?? 0;

  useEffect(() => {
    if (mangaIds) setDeleteDownloads(false);
  }, [mangaIds]);

  const handleRemove = () => {
    if (!mangaIds) return;
    remove.mutate(
      { mangaIds, deleteDownloads: deleteDownloads && downloads > 0 },
      { onSuccess: onRemoved, onSettled: onClose },
    );
  };

  return (
    <Dialog
      visible={mangaIds !== null}
      onClose={onClose}
      title="Remove from library?"
      message={`${count === 1 ? 'This manga leaves' : `These ${count} manga leave`} your library. Your history and reading progress are kept.`}
      confirm={{ label: 'Remove', kind: 'danger', loading: remove.isPending, onPress: handleRemove }}
    >
      {downloads > 0 && (
        <SwitchRow
          flush
          label={`Also delete ${plural(downloads, 'downloaded chapter')}`}
          value={deleteDownloads}
          onChange={setDeleteDownloads}
        />
      )}
    </Dialog>
  );
}
