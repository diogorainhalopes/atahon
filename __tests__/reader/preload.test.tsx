import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Image } from 'expo-image';

jest.mock('extension-bridge', () => ({
  __esModule: true,
  default: { getPageList: jest.fn(), getPageImage: jest.fn(), getImageUrl: jest.fn() },
}));
jest.mock('expo-image', () => ({ Image: { prefetch: jest.fn(async () => true) } }));
jest.mock('expo-network', () => ({ getNetworkStateAsync: async () => ({ isConnected: true }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: jest.fn() }) }));
let mockAnonymous = true;
jest.mock('@stores/settingsStore', () => ({
  useSettingsStore: (pick: (s: object) => unknown) => pick({ anonymousMode: mockAnonymous }),
}));
jest.mock('@/library/cleanUpDownloads', () => ({ deleteReadDownloads: jest.fn(async () => {}) }));
jest.mock('@utils/downloadPaths', () => ({
  readChapterIndex: jest.fn(),
  chapterDir: () => '/downloads/',
}));
jest.mock('@db/queries/downloads', () => ({}));
jest.mock('@db/queries/manga', () => ({ updateMangaLastRead: jest.fn(async () => {}) }));
jest.mock('@db/queries/reader', () => ({
  getKnownChapter: async (id: number) => ({ url: `/${id}`, name: `Chapter ${id}` }),
  markChapterRead: jest.fn(async () => {}),
  saveReadingProgress: jest.fn(async () => {}),
  upsertHistory: jest.fn(async () => {}),
  getAdjacentChapters: async () => ({ prev: null, next: { id: 2 } }),
}));

import ExtensionBridge from 'extension-bridge';
import { usePageLoader } from '@reader/usePageLoader';
import { useChapterNavigation } from '@reader/useChapterNavigation';
import { deleteReadDownloads } from '@/library/cleanUpDownloads';
import { markChapterRead } from '@db/queries/reader';
import { readChapterIndex } from '@utils/downloadPaths';

const getPageList = jest.mocked(ExtensionBridge.getPageList);
const getPageImage = jest.mocked(ExtensionBridge.getPageImage);
const downloaded = jest.mocked(readChapterIndex);

const PAGES = Array.from({ length: 100 }, (_, index) => ({ index, url: '', imageUrl: `https://example.com/${index}` }));
const index = { chapterId: 1, pageCount: 100, pages: PAGES.map((p) => ({ index: p.index, filename: `${p.index}.jpg` })) };

let client: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

beforeEach(() => {
  jest.clearAllMocks();
  mockAnonymous = true;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  getPageList.mockResolvedValue(PAGES as never);
  getPageImage.mockImplementation(async (_source, page) => `file:///cache/${page.index}`);
  downloaded.mockResolvedValue(null);
});
afterEach(() => client.clear());

describe('pages', () => {
  const requested = () => getPageImage.mock.calls.map(([, page]) => page.index).sort((a, b) => a - b);

  it('asks for the page being read, one behind and the configured number ahead', async () => {
    const { result, rerender } = renderHook(({ page }: { page: number }) => usePageLoader('1', 1, page, 3, 1), {
      wrapper,
      initialProps: { page: 40 },
    });
    await waitFor(() => expect(result.current.pages[43]?.state).toBe('ready'));
    expect(requested()).toEqual([39, 40, 41, 42, 43]);

    rerender({ page: 41 });
    await waitFor(() => expect(result.current.pages[44]?.state).toBe('ready'));
    expect(requested()).toEqual([39, 40, 41, 42, 43, 44]);
  });

  it('waits for the source when the page list is still cached from last time', async () => {
    client.setQueryData(['reader', 'pages', 1], PAGES);
    const { result, rerender } = renderHook(({ source }: { source: string }) => usePageLoader(source, 1, 0, 3, 1), {
      wrapper,
      initialProps: { source: '' },
    });
    await settle();
    expect(getPageImage).not.toHaveBeenCalled();

    rerender({ source: '1' });
    await waitFor(() => expect(result.current.pages[3]?.state).toBe('ready'));
    expect(getPageImage.mock.calls.every(([source]) => source === '1')).toBe(true);
  });

  it('does not decode a whole downloaded chapter', async () => {
    downloaded.mockResolvedValue(index as never);
    const { result } = renderHook(() => usePageLoader('1', 1, 0, 3, 1), { wrapper });
    await waitFor(() => expect(result.current.totalPages).toBe(100));
    expect(Image.prefetch).not.toHaveBeenCalled();
    expect(getPageImage).not.toHaveBeenCalled();
  });
});

describe('next chapter', () => {
  const open = (currentPage: number) =>
    renderHook(
      ({ page }: { page: number }) =>
        useChapterNavigation({ chapterId: 1, mangaId: 1, sourceId: '1', currentPage: page, totalPages: 100 }),
      { wrapper, initialProps: { page: currentPage } },
    );

  it('fetches its page list near the end, once', async () => {
    const { rerender } = open(50);
    await settle();
    expect(getPageList).not.toHaveBeenCalled();

    rerender({ page: 97 });
    await waitFor(() => expect(getPageList).toHaveBeenCalledWith('1', expect.objectContaining({ url: '/2' })));
    rerender({ page: 98 });
    await settle();
    expect(getPageList).toHaveBeenCalledTimes(1);
  });

  it('does not ask the source when it is downloaded', async () => {
    downloaded.mockResolvedValue(index as never);
    open(99);
    await settle();
    expect(getPageList).not.toHaveBeenCalled();
  });
});

describe('cleaning up', () => {
  const read = (...pages: number[]) => {
    const { result, unmount } = renderHook(
      () => useChapterNavigation({ chapterId: 1, mangaId: 1, sourceId: '1', currentPage: 0, totalPages: 100 }),
      { wrapper },
    );
    act(() => pages.forEach((page) => result.current.handlePageChange(page)));
    return unmount;
  };

  it('waits until a finished chapter is left, so going back a page still works', async () => {
    mockAnonymous = false;
    const leave = read(98, 99, 98);
    await settle();
    expect(markChapterRead).toHaveBeenCalledWith(1);
    expect(deleteReadDownloads).not.toHaveBeenCalled();

    leave();
    await settle();
    expect(deleteReadDownloads).toHaveBeenCalledTimes(1);
  });

  it('leaves everything as it is for an unfinished chapter, or when reading without a trace', async () => {
    mockAnonymous = false;
    read(50)();
    mockAnonymous = true;
    read(99)();
    await settle();
    expect(markChapterRead).not.toHaveBeenCalled();
    expect(deleteReadDownloads).not.toHaveBeenCalled();
  });
});
