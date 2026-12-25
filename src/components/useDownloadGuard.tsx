import { useCallback, useState } from 'react';
import { Dialog } from '@ui';
import { useSettingsStore } from '@stores/settingsStore';
import { onWifi } from '@utils/downloadNetwork';
import { needsNotificationPermission, requestNotificationPermission } from '@utils/notificationPermission';

type Step = { ask: 'notifications' | 'wifi'; start: () => void };

/** Asks what has to be asked before a download starts. Render `dialogs` once on the screen. */
export function useDownloadGuard() {
  const [step, setStep] = useState<Step | null>(null);

  const checkWifi = useCallback(async (start: () => void) => {
    if (useSettingsStore.getState().downloadOnWifiOnly && !(await onWifi())) return setStep({ ask: 'wifi', start });
    setStep(null);
    start();
  }, []);

  const guard = useCallback(
    async (start: () => void) => {
      if (await needsNotificationPermission()) return setStep({ ask: 'notifications', start });
      await checkWifi(start);
    },
    [checkWifi],
  );

  const dialogs = (
    <>
      <Dialog
        visible={step?.ask === 'notifications'}
        onClose={() => step && checkWifi(step.start)}
        title="Hear when it is done?"
        message="Downloads run in the background either way. A notification tells you when they finish."
        cancel="Not now"
        confirm={{
          label: 'Allow',
          onPress: async () => {
            if (!step) return;
            await requestNotificationPermission();
            await checkWifi(step.start);
          },
        }}
      />
      <Dialog
        visible={step?.ask === 'wifi'}
        onClose={() => setStep(null)}
        title="You are not on Wi-Fi"
        message="Downloads are set to use Wi-Fi only. You can turn that off and download on mobile data."
        confirm={{
          label: 'Use mobile data',
          onPress: () => {
            useSettingsStore.getState().setDownloadOnWifiOnly(false);
            step?.start();
            setStep(null);
          },
        }}
      />
    </>
  );

  return { guard, dialogs };
}
