import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ReadingMode = 'webtoon' | 'ltr' | 'rtl' | 'vertical';
export type ScaleType = 'fit-width' | 'fit-height' | 'fit-page' | 'original';

interface ReaderSession {
  chapterId: number | null;
  mangaId: number | null;
  currentPage: number;
  totalPages: number;
  isOverlayVisible: boolean;
}

interface ReaderSettings {
  readingMode: ReadingMode;
  scaleType: ScaleType;
  preloadCount: number;
  backgroundColor: string;
  keepScreenOn: boolean;
  showPageNumber: boolean;
  fullscreen: boolean;
  connectPages: boolean;
  scrubberBlur: boolean;
}

interface ReaderState extends ReaderSession, ReaderSettings {
  // Session actions
  openChapter: (chapterId: number, mangaId: number, currentPage?: number) => void;
  /** Does nothing if another chapter was opened meanwhile. */
  closeChapter: (chapterId: number) => void;
  setCurrentPage: (page: number) => void;
  setTotalPages: (total: number) => void;
  setOverlayVisible: (visible: boolean) => void;
  toggleOverlay: () => void;
  // Settings actions
  setReadingMode: (mode: ReadingMode) => void;
  setScaleType: (scale: ScaleType) => void;
  setBackgroundColor: (color: string) => void;
  setKeepScreenOn: (keep: boolean) => void;
  setConnectPages: (connect: boolean) => void;
}

export const useReaderStore = create<ReaderState>()(
  persist(
    (set) => ({
      // Session (not persisted — see partialize)
      chapterId: null,
      mangaId: null,
      currentPage: 0,
      totalPages: 0,
      isOverlayVisible: false,

      // Settings (persisted)
      readingMode: 'webtoon',
      scaleType: 'fit-width',
      preloadCount: 3,
      backgroundColor: '#000000',
      keepScreenOn: true,
      showPageNumber: true,
      fullscreen: true,
      connectPages: false,
      scrubberBlur: true,

      openChapter: (chapterId, mangaId, currentPage = 0) =>
        set({ chapterId, mangaId, currentPage, totalPages: 0, isOverlayVisible: false }),
      closeChapter: (chapterId) =>
        set((s) =>
          s.chapterId === chapterId ? { chapterId: null, mangaId: null, currentPage: 0, totalPages: 0 } : s,
        ),
      setCurrentPage: (currentPage) => set({ currentPage }),
      setTotalPages: (totalPages) => set({ totalPages }),
      setOverlayVisible: (isOverlayVisible) => set({ isOverlayVisible }),
      toggleOverlay: () => set((s) => ({ isOverlayVisible: !s.isOverlayVisible })),
      setReadingMode: (readingMode) => set({ readingMode }),
      setScaleType: (scaleType) => set({ scaleType }),
      setBackgroundColor: (backgroundColor) => set({ backgroundColor }),
      setKeepScreenOn: (keepScreenOn) => set({ keepScreenOn }),
      setConnectPages: (connectPages) => set({ connectPages }),
    }),
    {
      name: 'atahon-reader',
      storage: createJSONStorage(() => AsyncStorage),
      // Only persist settings, not session state
      partialize: (state) => ({
        readingMode: state.readingMode,
        scaleType: state.scaleType,
        preloadCount: state.preloadCount,
        backgroundColor: state.backgroundColor,
        keepScreenOn: state.keepScreenOn,
        showPageNumber: state.showPageNumber,
        fullscreen: state.fullscreen,
        connectPages: state.connectPages,
        scrubberBlur: state.scrubberBlur,
      }),
    },
  ),
);
