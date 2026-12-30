import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, space } from '@theme';
import { ListRow, Section, Segmented, Setting, Stepper, SwitchRow, Text, TopBar } from '@ui';
import { useSettingsStore } from '@stores/settingsStore';
import { requestNotificationPermission } from '@utils/notificationPermission';

const LAYOUTS = [
  { label: 'Covers', value: 'grid' },
  { label: 'List', value: 'list' },
] as const;
const SIZES = [
  { label: 'Small', value: 'small' },
  { label: 'Medium', value: 'medium' },
  { label: 'Large', value: 'large' },
] as const;
const INTERVALS = [
  { label: 'Off', value: '0' },
  { label: '6 h', value: '6' },
  { label: '12 h', value: '12' },
  { label: '24 h', value: '24' },
];
const LIMITS = [
  { label: 'None', value: '0' },
  { label: '2 GB', value: '2' },
  { label: '5 GB', value: '5' },
  { label: '10 GB', value: '10' },
];
const QUALITIES = [
  { label: 'Low', value: '65' },
  { label: 'Medium', value: '80' },
  { label: 'High', value: '90' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const s = useSettingsStore();

  const changeInterval = (hours: string) => {
    s.setLibraryUpdateInterval(Number(hours));
    if (hours !== '0') requestNotificationPermission();
  };

  return (
    <View style={styles.screen}>
      <TopBar title="Settings" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}>
        <Section title="Library">
          <Setting label="Layout">
            <Segmented label="Layout" options={LAYOUTS} value={s.libraryDisplayMode} onChange={s.setLibraryDisplayMode} />
          </Setting>
          {s.libraryDisplayMode === 'grid' && (
            <Setting label="Cover size">
              <Segmented label="Cover size" options={SIZES} value={s.gridSize} onChange={s.setGridSize} />
            </Setting>
          )}
          <ListRow
            title="Move or back up"
            subtitle="Take your library to another device, or keep a copy"
            opens
            onPress={() => router.push('/settings/library-file')}
          />
        </Section>

        <Section title="New chapters" note="Android decides the exact time. Pull down on Updates to check now.">
          <Setting label="Check your library every">
            <Segmented label="Check every" options={INTERVALS} value={String(s.libraryUpdateInterval)} onChange={changeInterval} />
          </Setting>
          {s.libraryUpdateInterval > 0 && (
            <>
              <SwitchRow label="Only on Wi-Fi" value={s.updateOnWifiOnly} onChange={s.setUpdateOnWifiOnly} />
              <SwitchRow label="Only while charging" value={s.updateWhileChargingOnly} onChange={s.setUpdateWhileChargingOnly} />
            </>
          )}
        </Section>

        <Section
          title="Downloads"
          note="Over the limit, new downloads replace the oldest chapters you have read. Unread chapters are never deleted."
        >
          <SwitchRow label="Only on Wi-Fi" value={s.downloadOnWifiOnly} onChange={s.setDownloadOnWifiOnly} />
          <View style={styles.row}>
            <View style={styles.fill}>
              <Text variant="strong">Chapters at once</Text>
              <Text variant="caption" tone="muted">
                Lower it if a source blocks you
              </Text>
            </View>
            <Stepper label="chapters" value={s.concurrentDownloads} min={1} max={10} onChange={s.setConcurrentDownloads} />
          </View>
          <SwitchRow
            label="Compress pages"
            hint="Takes less space on your device"
            value={s.compressDownloads}
            onChange={s.setCompressDownloads}
          />
          {s.compressDownloads && (
            <Setting label="Quality">
              <Segmented
                label="Quality"
                options={QUALITIES}
                value={String(s.downloadQuality)}
                onChange={(quality) => s.setDownloadQuality(Number(quality))}
              />
            </Setting>
          )}
          <SwitchRow
            label="Delete after reading"
            hint="When you leave a chapter you finished, or mark it as read"
            value={s.deleteAfterReading}
            onChange={s.setDeleteAfterReading}
          />
          <Setting label="Storage limit">
            <Segmented
              label="Storage limit"
              options={LIMITS}
              value={String(s.downloadLimitGb)}
              onChange={(gb) => s.setDownloadLimitGb(Number(gb))}
            />
          </Setting>
        </Section>

        <Section title="Extensions">
          <ListRow
            title="Trusted developers"
            subtitle="Whose extensions can run in Atahon"
            opens
            onPress={() => router.push('/settings/developers')}
          />
        </Section>

        <Section title="Privacy">
          <SwitchRow
            label="Read without a trace"
            hint="History and reading progress are not saved while this is on"
            value={s.anonymousMode}
            onChange={s.setAnonymousMode}
          />
        </Section>

        <Section title="Atahon">
          <SwitchRow
            label="Tell me about new versions"
            hint="Asks GitHub each time Atahon starts"
            value={s.checkForAppUpdates}
            onChange={s.setCheckForAppUpdates}
          />
        </Section>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.lg, paddingVertical: space.sm },
});
