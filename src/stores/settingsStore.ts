import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type LibraryDisplayMode = 'grid' | 'list';
export type GridSize = 'small' | 'medium' | 'large';

interface SettingsState {
  // Appearance
  gridSize: GridSize;
  libraryDisplayMode: LibraryDisplayMode;
  // Library
  libraryUpdateInterval: number; // hours, 0 = manual only
  updateOnWifiOnly: boolean;
  updateWhileChargingOnly: boolean;
  // Downloads
  concurrentDownloads: number;
  downloadOnWifiOnly: boolean;
  compressDownloads: boolean;
  downloadQuality: number; // WebP quality 1–100
  deleteAfterReading: boolean;
  downloadLimitGb: number; // 0 = no limit
  // Privacy
  anonymousMode: boolean;
  // New versions of Atahon
  checkForAppUpdates: boolean;
  skippedVersion: string | null;
  // Actions
  setGridSize: (size: GridSize) => void;
  setLibraryDisplayMode: (mode: LibraryDisplayMode) => void;
  setLibraryUpdateInterval: (hours: number) => void;
  setUpdateOnWifiOnly: (wifiOnly: boolean) => void;
  setUpdateWhileChargingOnly: (chargingOnly: boolean) => void;
  setConcurrentDownloads: (n: number) => void;
  setDownloadOnWifiOnly: (wifiOnly: boolean) => void;
  setCompressDownloads: (enabled: boolean) => void;
  setDownloadQuality: (quality: number) => void;
  setDeleteAfterReading: (enabled: boolean) => void;
  setDownloadLimitGb: (gb: number) => void;
  setAnonymousMode: (enabled: boolean) => void;
  setCheckForAppUpdates: (enabled: boolean) => void;
  setSkippedVersion: (version: string) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      gridSize: 'medium',
      libraryDisplayMode: 'grid',
      libraryUpdateInterval: 12,
      updateOnWifiOnly: false,
      updateWhileChargingOnly: false,
      concurrentDownloads: 6,
      downloadOnWifiOnly: false,
      compressDownloads: true,
      downloadQuality: 80,
      deleteAfterReading: false,
      downloadLimitGb: 0,
      anonymousMode: false,
      checkForAppUpdates: true,
      skippedVersion: null,

      setGridSize: (gridSize) => set({ gridSize }),
      setLibraryDisplayMode: (libraryDisplayMode) => set({ libraryDisplayMode }),
      setLibraryUpdateInterval: (libraryUpdateInterval) => set({ libraryUpdateInterval }),
      setUpdateOnWifiOnly: (updateOnWifiOnly) => set({ updateOnWifiOnly }),
      setUpdateWhileChargingOnly: (updateWhileChargingOnly) => set({ updateWhileChargingOnly }),
      setConcurrentDownloads: (concurrentDownloads) => set({ concurrentDownloads }),
      setDownloadOnWifiOnly: (downloadOnWifiOnly) => set({ downloadOnWifiOnly }),
      setCompressDownloads: (compressDownloads) => set({ compressDownloads }),
      setDownloadQuality: (downloadQuality) => set({ downloadQuality }),
      setDeleteAfterReading: (deleteAfterReading) => set({ deleteAfterReading }),
      setDownloadLimitGb: (downloadLimitGb) => set({ downloadLimitGb }),
      setAnonymousMode: (anonymousMode) => set({ anonymousMode }),
      setCheckForAppUpdates: (checkForAppUpdates) => set({ checkForAppUpdates }),
      setSkippedVersion: (skippedVersion) => set({ skippedVersion }),
    }),
    {
      name: 'atahon-settings',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
