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
});
