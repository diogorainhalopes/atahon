import { Pressable, StyleSheet, View } from 'react-native';
import { Check } from 'phosphor-react-native';
import { color, radius, size, space } from '@theme';
import { Segmented, Setting, Sheet, SwitchRow } from '@ui';
import { useReaderStore, type ReadingMode, type ScaleType } from '@stores/readerStore';

const MODES: { label: string; value: ReadingMode }[] = [
  { label: 'Strip', value: 'webtoon' },
  { label: 'Right', value: 'ltr' },
  { label: 'Left', value: 'rtl' },
  { label: 'Down', value: 'vertical' },
];

const SCALES: { label: string; value: ScaleType }[] = [
  { label: 'Width', value: 'fit-width' },
  { label: 'Height', value: 'fit-height' },
  { label: 'Page', value: 'fit-page' },
  { label: 'Original', value: 'original' },
];

/** What a page lies on. These are the reader's choice, not colours of the app. */
const BACKGROUNDS = [
  { name: 'Black', value: '#000000' },
  { name: 'Dark grey', value: '#1A1A1A' },
  { name: 'Grey', value: '#333333' },
  { name: 'White', value: '#FFFFFF' },
];

export function ReaderSettingsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const s = useReaderStore();
  return (
    <Sheet visible={visible} onClose={onClose} title="Reading" seeThrough>
      <View style={styles.body}>
        <Setting label="Pages go" flush>
          <Segmented label="Pages go" options={MODES} value={s.readingMode} onChange={s.setReadingMode} />
        </Setting>
        {s.readingMode === 'webtoon' ? (
          <SwitchRow flush label="No gaps between pages" value={s.connectPages} onChange={s.setConnectPages} />
        ) : (
          <Setting label="Fit to" flush>
            <Segmented label="Fit to" options={SCALES} value={s.scaleType} onChange={s.setScaleType} />
          </Setting>
        )}
        <Setting label="Background" flush>
          <View style={styles.swatches} accessibilityRole="radiogroup">
            {BACKGROUNDS.map(({ name, value }) => {
              const chosen = s.backgroundColor === value;
              return (
                <Pressable
                  key={value}
                  onPress={() => s.setBackgroundColor(value)}
                  accessibilityRole="radio"
                  accessibilityLabel={name}
                  accessibilityState={{ checked: chosen }}
                  style={[styles.swatch, { backgroundColor: value }, chosen && styles.chosen]}
                >
                  {chosen && <Check size={20} weight="bold" color={value === '#FFFFFF' ? color.onPaper : color.paper} />}
                </Pressable>
              );
            })}
          </View>
        </Setting>
        <SwitchRow flush label="Keep the screen on" value={s.keepScreenOn} onChange={s.setKeepScreenOn} />
        <SwitchRow
          flush
          label="Show the page number"
          value={s.showPageNumber}
          onChange={(showPageNumber) => useReaderStore.setState({ showPageNumber })}
        />
        <SwitchRow
          flush
          label="Blur page previews"
          hint="Hides what is coming while you look for a page"
          value={s.scrubberBlur}
          onChange={(scrubberBlur) => useReaderStore.setState({ scrubberBlur })}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.xl },
  swatches: { flexDirection: 'row', gap: space.md },
  swatch: {
    width: size.touch,
    height: size.touch,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: color.line,
  },
  chosen: { borderWidth: 2, borderColor: color.accent },
});
