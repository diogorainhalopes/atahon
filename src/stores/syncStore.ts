import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import type { SyncExtension } from '@/sync/types';

export interface RemoteDeviceInfo {
  deviceId: string;
  deviceName: string;
  lastSeenExportedAt: number; // exportedAt of the newest snapshot imported from it
  lastImportedAt: number; // local unix seconds when we last imported it
}

export interface RemoteExtensionInfo extends SyncExtension {
  deviceName: string;
}

interface SyncState {
  deviceId: string;
  deviceName: string;
  folderUri: string | null;
  cursors: Record<string, number>; // remote deviceId -> exportedAt last imported
  remoteDevices: Record<string, RemoteDeviceInfo>;
  remoteExtensions: RemoteExtensionInfo[];
  lastExportAt: number | null;
  lastExportHash: string | null;
  lastError: string | null;
  // Actions
  setDeviceName: (name: string) => void;
  setFolder: (uri: string) => void;
  disconnect: () => void;
  setCursor: (deviceId: string, exportedAt: number) => void;
  recordRemoteDevice: (info: RemoteDeviceInfo) => void;
  setRemoteExtensions: (exts: RemoteExtensionInfo[]) => void;
  markExported: (at: number, hash: string) => void;
  setLastError: (error: string | null) => void;
}

function generateDeviceId(): string {
  let id = '';
  for (let i = 0; i < 32; i++) {
    id += Math.floor(Math.random() * 16).toString(16);
  }
  return id;
}

export const useSyncStore = create<SyncState>()(
  persist(
    (set) => ({
      deviceId: generateDeviceId(),
      deviceName: Constants.deviceName ?? 'My device',
      folderUri: null,
      cursors: {},
      remoteDevices: {},
      remoteExtensions: [],
      lastExportAt: null,
      lastExportHash: null,
      lastError: null,

      setDeviceName: (deviceName) => set({ deviceName }),
      setFolder: (folderUri) => set({ folderUri }),
      disconnect: () =>
        set({
          folderUri: null,
          cursors: {},
          remoteDevices: {},
          remoteExtensions: [],
          lastExportAt: null,
          lastExportHash: null,
          lastError: null,
        }),
      setCursor: (deviceId, exportedAt) =>
        set((s) => ({ cursors: { ...s.cursors, [deviceId]: exportedAt } })),
      recordRemoteDevice: (info) =>
        set((s) => ({ remoteDevices: { ...s.remoteDevices, [info.deviceId]: info } })),
      setRemoteExtensions: (remoteExtensions) => set({ remoteExtensions }),
      markExported: (lastExportAt, lastExportHash) => set({ lastExportAt, lastExportHash }),
      setLastError: (lastError) => set({ lastError }),
    }),
    {
      name: 'atahon-sync',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
