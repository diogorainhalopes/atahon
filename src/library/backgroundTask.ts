import * as BackgroundTask from 'expo-background-task';
import * as Battery from 'expo-battery';
import * as TaskManager from 'expo-task-manager';
import ExtensionBridge from 'extension-bridge';
import { runMigrations } from '@db/client';
import { mangaKeys } from '@queries/manga';
import { useSettingsStore } from '@stores/settingsStore';
import { Logger } from '@utils/logger';
import { onWifi } from '@utils/downloadNetwork';
import { queryClient } from '@utils/queryClient';
import { describeUpdate, updateLibrary } from './updateLibrary';

const TASK = 'library-update';
const MODULE = 'LibraryUpdate';

/**
 * Android wakes the app about this often, in minutes. Whether anything is due is decided here,
 * because the module cannot wait for Wi-Fi or a charger.
 */
const WAKE_UP_EVERY = 60;

TaskManager.defineTask(TASK, async () => {
  try {
    await checkForNewChapters();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (e) {
    Logger.error(MODULE, 'Background check failed:', e);
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Turns the background check on or off, following the settings. */
export async function scheduleLibraryUpdates(): Promise<void> {
  if (useSettingsStore.getState().libraryUpdateInterval > 0) {
    await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: WAKE_UP_EVERY });
  } else {
    await BackgroundTask.unregisterTaskAsync(TASK);
  }
}

export async function checkForNewChapters(): Promise<void> {
  // Without a screen, nothing else has loaded the settings or prepared the database.
  if (!useSettingsStore.persist.hasHydrated()) await useSettingsStore.persist.rehydrate();
  const { libraryUpdateInterval, updateOnWifiOnly, updateWhileChargingOnly } = useSettingsStore.getState();
  if (libraryUpdateInterval === 0) return;
  if (updateOnWifiOnly && !(await onWifi())) return Logger.info(MODULE, 'Not on Wi-Fi, trying again later');
  if (updateWhileChargingOnly && !(await charging())) return Logger.info(MODULE, 'Not charging, trying again later');
  runMigrations();

  const now = Math.floor(Date.now() / 1000);
  const update = await updateLibrary(now - libraryUpdateInterval * 3600);
  Logger.info(MODULE, `Found new chapters in ${update.news.length} manga, ${update.failedSources} source(s) failed`);
  if (update.news.length === 0) return;

  queryClient.invalidateQueries({ queryKey: mangaKeys.all });
  await ExtensionBridge.notifyNewChapters(
    describeUpdate({ ...update, failedSources: 0 }),
    update.news.map(({ manga, chapters }) =>
      `${manga.title}: ${chapters.length === 1 ? chapters[0].name : `${chapters.length} chapters`}`,
    ),
  );
}

async function charging(): Promise<boolean> {
  const state = await Battery.getBatteryStateAsync();
  return state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL;
}
