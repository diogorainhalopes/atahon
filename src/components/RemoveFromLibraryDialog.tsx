import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { colors } from '@theme/colors';
import { typography, fontFamily } from '@theme/typography';
import { radius, spacing } from '@theme/spacing';
import { useDownloadCount } from '@queries/downloads';
import { useRemoveFromLibrary } from '@queries/manga';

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
    <Modal visible={mangaIds !== null} animationType="fade" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.dialog} onPress={() => {}}>
          <Text style={styles.title} accessibilityRole="header">Remove from library</Text>
          <Text style={styles.text}>
            {count === 1 ? 'This manga leaves' : `These ${count} manga leave`} your library. Your
            history and reading progress are kept.
          </Text>
          {downloads > 0 && (
            <View style={styles.option}>
              <Text style={styles.optionText}>
                Also delete {downloads} downloaded {downloads === 1 ? 'chapter' : 'chapters'}
              </Text>
              <Switch
                value={deleteDownloads}
                onValueChange={setDeleteDownloads}
                accessibilityLabel="Also delete downloaded chapters"
                trackColor={{ false: colors.border.DEFAULT, true: colors.accent.muted }}
                thumbColor={deleteDownloads ? colors.accent.DEFAULT : colors.text.muted}
              />
            </View>
          )}
          <View style={styles.buttons}>
            <TouchableOpacity style={[styles.button, styles.cancel]} onPress={onClose} accessibilityRole="button">
              <Text style={styles.buttonText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.button, styles.remove]}
              onPress={handleRemove}
              disabled={remove.isPending}
              accessibilityRole="button"
            >
              <Text style={styles.buttonText}>Remove</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing[5],
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  dialog: {
    backgroundColor: colors.background.card,
    borderRadius: radius['2xl'],
    padding: spacing[5],
    width: '100%',
    maxWidth: 320,
    gap: spacing[4],
  },
  title: {
    fontSize: typography.sizes.lg,
    fontFamily: fontFamily.semibold,
    color: colors.text.primary,
  },
  text: {
    fontSize: typography.sizes.sm,
    fontFamily: fontFamily.regular,
    color: colors.text.secondary,
    lineHeight: typography.sizes.sm * 1.5,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  optionText: {
    flex: 1,
    fontSize: typography.sizes.sm,
    fontFamily: fontFamily.medium,
    color: colors.text.primary,
  },
  buttons: {
    flexDirection: 'row',
    gap: spacing[2],
  },
  button: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancel: {
    backgroundColor: colors.surface.DEFAULT,
    borderWidth: 1,
    borderColor: colors.border.DEFAULT,
  },
  remove: {
    backgroundColor: colors.status.error,
  },
  buttonText: {
    fontSize: typography.sizes.base,
    fontFamily: fontFamily.semibold,
    color: colors.text.primary,
  },
});
