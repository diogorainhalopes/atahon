export type PageLoadState = 'queue' | 'loading' | 'ready' | 'error';

export interface ReaderPage {
  index: number;
  url?: string;
  imageUrl?: string;
  /** Size of the image, when it is known before it is drawn. */
  width?: number;
  height?: number;
  state: PageLoadState;
  error?: string;
}

export interface ReaderChapter {
  id: number;
  mangaId: number;
  sourceId: string;
  sourceUrl: string;
  name: string;
  chapterNumber: number | null;
  lastPageRead: number;
  read: boolean;
}

export type TapZone = 'left' | 'center' | 'right';
