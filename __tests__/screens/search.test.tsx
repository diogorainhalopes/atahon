jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), __esModule: true, useReducedMotion: () => true }));
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({}),
}));
jest.mock('@db/client', () => ({ db: {} }));
jest.mock('@queries/manga', () => ({
  useLibraryManga: () => ({
    data: [{ id: 7, sourceId: 'a', sourceUrl: '/frieren', title: 'Frieren', author: 'Kanehito Yamada', artist: null }],
  }),
}));
jest.mock('extension-bridge', () => {
  const bridge = { searchManga: jest.fn(), getInstalledExtensions: jest.fn() };
  return { __esModule: true, default: bridge, ExtensionBridge: bridge };
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import ExtensionBridge from 'extension-bridge';
import { useSourceStore } from '@stores/sourceStore';
import SearchScreen from '../../app/search/index';

const search = jest.mocked(ExtensionBridge.searchManga);
const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } });
afterEach(() => client.clear());

it('shows the library at once and each source as it answers, whatever the others do', async () => {
  const sources = ['a', 'b', 'c', 'off'].map((id) => ({ id, name: `Source ${id}`, lang: 'en' }));
  jest.mocked(ExtensionBridge.getInstalledExtensions).mockResolvedValue([{ sources }] as never);
  useSourceStore.setState({ enabledSourceIds: ['a', 'b', 'c'] });
  let answerC: (page: object) => void = () => {};
  search.mockImplementation((id) => {
    if (id === 'a') return Promise.resolve({ mangas: [{ url: '/frieren', title: 'Frieren' }], hasNextPage: false }) as never;
    if (id === 'b') return Promise.reject(new Error('HTTP 503'));
    return new Promise((resolve) => (answerC = resolve)) as never;
  });

  await render(<QueryClientProvider client={client}><SearchScreen /></QueryClientProvider>);
  await screen.findByText('Search everywhere');
  const field = screen.getByLabelText('Title or author');
  await fireEvent.changeText(field, 'yamada');
  expect(screen.getByText('In your library')).toBeTruthy();
  expect(search).not.toHaveBeenCalled();

  await fireEvent.changeText(field, 'frieren');
  await fireEvent(field, 'submitEditing');
  expect(await screen.findByText('Source a')).toBeTruthy();
  expect(screen.getByLabelText('Frieren, In library')).toBeTruthy();
  expect(screen.getByText('Searching 1 more source')).toBeTruthy();

  answerC({ mangas: [], hasNextPage: false });
  expect(await screen.findByText('Could not search Source b.')).toBeTruthy();
  expect(screen.getByText('Nothing in Source c.')).toBeTruthy();
  expect(search.mock.calls.map(([id]) => id)).toEqual(['a', 'b', 'c']);

  await fireEvent.press(screen.getByLabelText('All results from Source a, EN'));
  expect(mockPush).toHaveBeenCalledWith(
    expect.objectContaining({ params: { sourceId: 'a', name: 'Source a', query: 'frieren' } }),
  );
});
