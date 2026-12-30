import { useCallback, useState } from 'react';
import { Dialog } from '@ui';
import { useSettingsStore } from '@stores/settingsStore';
import { checkSpace, type OverLimit, type Wanted } from '@/library/downloadSpace';
import { formatSize } from '@utils/format';
import { Logger } from '@utils/logger';
import { onWifi } from '@utils/downloadNetwork';
import { needsNotificationPermission, requestNotificationPermission } from '@utils/notificationPermission';

type Step = { ask: 'notifications' | 'wifi'; start: () => void } | { ask: 'space'; over: OverLimit; start: () => void };

function describe({ expected, limit, deletesRead }: OverLimit): string {
  const size = `Downloads may take up about ${formatSize(expected)}, and your limit is ${formatSize(limit)}.`;
  return deletesRead
    ? `${size} The oldest chapters you have read are deleted to make room. Unread chapters stay, so it can still go over.`
    : `${size} There are no read chapters to delete, so it would go over.`;
}

/** Asks what has to be asked before a download starts. Render `dialogs` once on the screen. */
export function useDownloadGuard() {
  const [step, setStep] = useState<Step | null>(null);

  const checkWifi = useCallback(async (start: () => void) => {
    if (useSettingsStore.getState().downloadOnWifiOnly && !(await onWifi())) return setStep({ ask: 'wifi', start });
    setStep(null);
    start();
  }, []);

  const checkNotifications = useCallback(
    async (start: () => void) => {
      if (await needsNotificationPermission()) return setStep({ ask: 'notifications', start });
      await checkWifi(start);
    },
    [checkWifi],
  );

  const guard = useCallback(
    async (wanted: Wanted[], start: () => void) => {
      const over = await checkSpace(wanted).catch((e) => {
        // Not knowing the size is no reason to stop a download.
        Logger.warn('Downloads', 'Checking the space failed:', e);
        return null;
      });
      if (over) return setStep({ ask: 'space', over, start });
      await checkNotifications(start);
    },
    [checkNotifications],
  );

  const dialogs = (
    <>
      <Dialog
        visible={step?.ask === 'space'}
        onClose={() => setStep(null)}
        title="This may go over your limit"
        message={step?.ask === 'space' ? describe(step.over) : undefined}
        confirm={{ label: 'Download anyway', onPress: () => step && checkNotifications(step.start) }}
      />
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
