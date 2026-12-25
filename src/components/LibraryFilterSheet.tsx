import { StyleSheet, View } from 'react-native';
import { space } from '@theme';
import { Button, Chip, Segmented, Setting, Sheet } from '@ui';
import { useSettingsStore, type GridSize, type LibraryDisplayMode } from '@stores/settingsStore';

export type MangaReadingStatus = 'completed' | 'caught_up' | 'reading' | 'not_started';

const STATUSES: { label: string; value: MangaReadingStatus }[] = [
  { label: 'Reading', value: 'reading' },
  { label: 'Not started', value: 'not_started' },
  { label: 'Caught up', value: 'caught_up' },
  { label: 'Completed', value: 'completed' },
];

const LAYOUTS: { label: string; value: LibraryDisplayMode }[] = [
  { label: 'Covers', value: 'grid' },
  { label: 'List', value: 'list' },
];

const SIZES: { label: string; value: GridSize }[] = [
  { label: 'Small', value: 'small' },
  { label: 'Medium', value: 'medium' },
  { label: 'Large', value: 'large' },
];

interface LibraryFilterSheetProps {
  visible: boolean;
  onClose: () => void;
  activeFilters: Set<MangaReadingStatus>;
  onToggle: (status: MangaReadingStatus) => void;
  onClear: () => void;
}

export default function LibraryFilterSheet({ visible, onClose, activeFilters, onToggle, onClear }: LibraryFilterSheetProps) {
  const { libraryDisplayMode, setLibraryDisplayMode, gridSize, setGridSize } = useSettingsStore();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="View"
      seeThrough
      footer={
        <>
          <Button label="Clear filters" kind="soft" disabled={activeFilters.size === 0} onPress={onClear} style={styles.wide} />
          <Button label="Done" onPress={onClose} style={styles.wide} />
        </>
      }
    >
      <View style={styles.body}>
        <Setting label="Only show" flush>
          <View style={styles.chips}>
            {STATUSES.map(({ label, value }) => (
              <Chip key={value} label={label} selected={activeFilters.has(value)} onPress={() => onToggle(value)} />
            ))}
          </View>
        </Setting>
        <Setting label="Layout" flush>
          <Segmented label="Layout" options={LAYOUTS} value={libraryDisplayMode} onChange={setLibraryDisplayMode} />
        </Setting>
        {libraryDisplayMode === 'grid' && (
          <Setting label="Cover size" flush>
            <Segmented label="Cover size" options={SIZES} value={gridSize} onChange={setGridSize} />
          </Setting>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.xl },
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.sm },
  wide: { flex: 1 },
});
