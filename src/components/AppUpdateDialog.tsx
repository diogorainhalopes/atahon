import { useEffect, useState } from 'react';
import { Linking, StyleSheet } from 'react-native';
import Constants from 'expo-constants';
import ExtensionBridge from 'extension-bridge';
import { CheckSquare, Square } from '@icons';
import { color, size, space } from '@theme';
import { Dialog, Press, showToast, Text } from '@ui';
import { useSettingsStore } from '@stores/settingsStore';
import { findAppUpdate, type AppUpdate } from '@utils/appUpdate';
import { Logger } from '@utils/logger';

const current = Constants.expoConfig?.version ?? '';

/** Looks for a new version of Atahon once, when the app starts. */
export function AppUpdateDialog() {
  const [update, setUpdate] = useState<AppUpdate | null>(null);
  const [skip, setSkip] = useState(false);

  useEffect(() => {
    const check = async () => {
      const { checkForAppUpdates, skippedVersion } = useSettingsStore.getState();
      if (!checkForAppUpdates) return;
      const found = await findAppUpdate(current, ExtensionBridge.getCpuTypes());
      if (found && found.version !== skippedVersion) setUpdate(found);
    };
    // Being offline is normal, and the next start tries again.
    const start = () => void check().catch((e) => Logger.warn('AppUpdate', 'Could not look for a new version:', e));
    if (useSettingsStore.persist.hasHydrated()) return start();
    return useSettingsStore.persist.onFinishHydration(start);
  }, []);

  const close = () => {
    if (skip && update) useSettingsStore.getState().setSkippedVersion(update.version);
    setUpdate(null);
  };

  return (
    <Dialog
      visible={update !== null}
      onClose={close}
      title={`Atahon ${update?.version} is out`}
      message={`You have ${current}. Your library and downloads stay when you update.`}
      cancel="Not now"
      confirm={{
        label: 'Update',
        onPress: () => {
          close();
          if (update) Linking.openURL(update.url).catch(() => showToast('Could not open the download'));
        },
      }}
    >
      <Press
        sink={1}
        onPress={() => setSkip(!skip)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: skip }}
        accessibilityLabel="Do not show again for this version"
        style={styles.skip}
      >
        {skip ? <CheckSquare size={size.icon} color={color.accent} weight="fill" /> : <Square size={size.icon} color={color.muted} />}
        <Text style={styles.label}>Do not show again for this version</Text>
      </Press>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  skip: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  label: { flex: 1 },
});
