import AsyncStorage from '@react-native-async-storage/async-storage';
import { useReaderStore } from '../../src/stores/readerStore';
import { useSettingsStore } from '../../src/stores/settingsStore';

// Mock AsyncStorage
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('settingsStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset the store to initial state
    useSettingsStore.setState({
      libraryUpdateInterval: 12,
    });
  });

  describe('setLibraryUpdateInterval', () => {
    it('updates the store state with the new interval', () => {
      useSettingsStore.getState().setLibraryUpdateInterval(24);
      expect(useSettingsStore.getState().libraryUpdateInterval).toBe(24);
    });

    it('updates state to 0 (manual only)', () => {
      useSettingsStore.getState().setLibraryUpdateInterval(0);
      expect(useSettingsStore.getState().libraryUpdateInterval).toBe(0);
    });
  });

  it('still loads settings saved with options that were removed', async () => {
    await AsyncStorage.setItem(
      'atahon-settings',
      JSON.stringify({ state: { gridSize: 'large', showUnreadBadges: false, defaultReadingMode: 'rtl' }, version: 0 }),
    );
    await AsyncStorage.setItem(
      'atahon-reader',
      JSON.stringify({ state: { readingMode: 'rtl', pageLayout: 'double' }, version: 0 }),
    );
    await useSettingsStore.persist.rehydrate();
    await useReaderStore.persist.rehydrate();
    expect(useSettingsStore.getState()).toMatchObject({ gridSize: 'large', concurrentDownloads: 6 });
    expect(useReaderStore.getState()).toMatchObject({ readingMode: 'rtl', preloadCount: 3 });
  });
});
