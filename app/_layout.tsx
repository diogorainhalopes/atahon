import '../global.css';

import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from '@expo-google-fonts/exo-2';
import {
  Exo2_400Regular,
  Exo2_500Medium,
  Exo2_600SemiBold,
  Exo2_700Bold,
} from '@expo-google-fonts/exo-2';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '@theme/ThemeProvider';
import { MigrationErrorScreen } from '@components/MigrationErrorScreen';

import { runMigrations } from '@db/client';
import { restoreQueueOnStartup } from '@db/queries/downloads';
import ExtensionBridge from 'extension-bridge';
import { Logger } from '@utils/logger';
import { queryClient } from '@utils/queryClient';
import { scheduleLibraryUpdates } from '@/library/backgroundTask';
import { useSettingsStore } from '@stores/settingsStore';
import { startWorker, stopWorker } from '@utils/downloadWorker';
import { useDownloadStore } from '@stores/downloadStore';

// Prevent splash from auto hiding
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Exo2_400Regular,
    Exo2_500Medium,
    Exo2_600SemiBold,
    Exo2_700Bold,
  });
  const [appReady, setAppReady] = useState(false);
  const [migrationError, setMigrationError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    async function prepare() {
      try {
        runMigrations();
        setMigrationError(null);
      } catch (e) {
        // Nothing else may touch a database that is not up to date.
        Logger.error('Boot', 'Migration failed:', e);
        setMigrationError(e instanceof Error ? e : new Error(String(e)));
        setAppReady(true);
        return;
      }

      try {
        await ExtensionBridge.loadInstalledExtensions();

        // Restore download queue from DB and start worker
        const queueItems = await restoreQueueOnStartup();
        if (queueItems.length > 0) {
          Logger.debug('Boot', `Restoring ${queueItems.length} downloads from queue`);
          for (const item of queueItems) {
            useDownloadStore.getState().enqueue({
              id: item.chapterId,
              chapterId: item.chapterId,
              mangaId: item.mangaId,
              mangaTitle: item.mangaTitle,
              chapterName: item.chapterName,
              sourceId: item.sourceId,
              chapterUrl: item.chapterUrl,
            });
          }
          startWorker();
        }
      } catch (e) {
        Logger.error('Boot', 'Prepare failed:', e);
      } finally {
        setAppReady(true);
      }
    }

    prepare();

    // Cleanup: stop worker on unmount
    return () => {
      stopWorker();
    };
  }, [attempt]);

  // Keep the background check in step with the setting, once the saved one is known.
  useEffect(() => {
    const schedule = () =>
      scheduleLibraryUpdates().catch((e) => Logger.error('Boot', 'Scheduling library updates failed:', e));
    if (useSettingsStore.persist.hasHydrated()) schedule();
    const stopWaiting = useSettingsStore.persist.onFinishHydration(schedule);
    const stopFollowing = useSettingsStore.subscribe((state, previous) => {
      if (state.libraryUpdateInterval !== previous.libraryUpdateInterval) schedule();
    });
    return () => {
      stopWaiting();
      stopFollowing();
    };
  }, []);

  // A background check may have queued downloads that could not start then.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      const waiting = useDownloadStore.getState().queue.some((item) => item.status === 'queued');
      if (state === 'active' && waiting) startWorker();
    });
    return () => subscription.remove();
  }, []);

  // Hide splash once both app and fonts are ready
  useEffect(() => {
    if (appReady && (fontsLoaded || fontError)) {
      SplashScreen.hideAsync();
    }
  }, [appReady, fontsLoaded, fontError]);

  if (!appReady || (!fontsLoaded && !fontError)) return null;

  if (migrationError) {
    return (
      <SafeAreaProvider>
        <ThemeProvider>
          <StatusBar style="light" backgroundColor="#080808" />
          <MigrationErrorScreen error={migrationError} onRetry={() => setAttempt((n) => n + 1)} />
        </ThemeProvider>
      </SafeAreaProvider>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
          <StatusBar style="light" backgroundColor="#080808" />

          <Stack screenOptions={{ headerShown: false, animation: 'fade_from_bottom', animationDuration: 320 }}>
            <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
            <Stack.Screen name="(modals)" options={{ presentation: 'transparentModal', headerShown: false, animation: 'fade' }} />
            <Stack.Screen name="extensions" options={{ animation: 'fade_from_bottom', animationDuration: 320 }} />
            <Stack.Screen name="downloads" options={{ animation: 'fade_from_bottom', animationDuration: 320 }} />
            <Stack.Screen name="settings" options={{ animation: 'fade_from_bottom', animationDuration: 320 }} />
            <Stack.Screen name="buckets" options={{ animation: 'fade_from_bottom', animationDuration: 320 }} />

            <Stack.Screen
              name="manga/[mangaId]/index"
              options={{ animation: 'fade_from_bottom', animationDuration: 320 }}
            />

            <Stack.Screen
              name="manga/[mangaId]/reader/[chapterId]"
              options={{ animation: 'fade_from_bottom', animationDuration: 300 }}
            />
          </Stack>
          </ThemeProvider>

        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
