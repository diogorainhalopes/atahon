import { act, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from 'react-native';
import { Image } from 'expo-image';
import { ExtensionBridge } from 'extension-bridge';
import { CoverImage } from '@/components/ui/CoverImage';
import { useCoverTint } from '@hooks/useCoverTint';
import { color } from '@theme';

const mockShown = jest.fn();
jest.mock('expo-image', () => {
  const Image = (props: object) => {
    mockShown(props);
    return null;
  };
  return { Image: Object.assign(Image, { loadAsync: jest.fn(), generateBlurhashAsync: jest.fn() }) };
});
jest.mock('extension-bridge', () => ({ ExtensionBridge: { getInstalledExtensions: jest.fn() } }));
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));

const headers = { Referer: 'https://site.example/' };
const uri = 'https://site.example/cover.jpg';
const latest = () => mockShown.mock.calls.at(-1)[0];
const installed = jest.mocked(ExtensionBridge.getInstalledExtensions);

let client: QueryClient;
const show = (ui: React.ReactElement) => render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } });
  installed.mockResolvedValue([{ sources: [{ id: '1', headers }, { id: '2' }] }] as never);
});
afterEach(() => client.clear());

it('asks for a cover with the headers of its source', async () => {
  await show(<CoverImage uri={uri} sourceId="1" />);
  await waitFor(() => expect(latest().source).toEqual({ uri, headers }));
});

it('does not send a login to another host', async () => {
  const login = { ...headers, Authorization: 'secret' };
  installed.mockResolvedValue([{ sources: [{ id: '1', baseUrl: 'https://site.example', headers: login }] }] as never);
  await show(<CoverImage uri="https://cdn.example/cover.jpg" sourceId="1" />);
  await waitFor(() => expect(latest().source.headers).toEqual(headers));
  await show(<CoverImage uri={uri} sourceId="1" />);
  await waitFor(() => expect(latest().source.headers).toEqual(login));
});

it('asks over https, because Android blocks http in release builds', async () => {
  await show(<CoverImage uri="http://site.example/cover.jpg" sourceId="2" />);
  expect(latest().source.uri).toBe(uri);
});

it('does not load a cover again when it showed before the headers were known', async () => {
  let deliver!: (value: never) => void;
  installed.mockReturnValue(new Promise((resolve) => (deliver = resolve)));
  await show(<CoverImage uri={uri} sourceId="1" />);
  const before = latest().source;
  await act(async () => latest().onLoad());
  await act(async () => deliver([{ sources: [{ id: '1', headers }] }] as never));
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(latest().source).toBe(before);
});

it('finds the colour from a small copy of the cover, with the headers of its source', async () => {
  const small = { release: jest.fn() };
  jest.mocked(Image.loadAsync).mockImplementation(async (source) => {
    if (!(source as { headers?: object }).headers) throw new Error('403');
    return small as never;
  });
  jest.mocked(Image.generateBlurhashAsync).mockResolvedValue('LEHV6nWB2yk8pyo0adR*.7kCMdnj');
  function Tint() {
    return <Text>{useCoverTint(uri, '1')}</Text>;
  }
  await show(<Tint />);
  await waitFor(() => expect(screen.queryByText(color.paper)).toBeNull());
  expect(Image.loadAsync).toHaveBeenLastCalledWith({ uri, headers }, { maxWidth: 48, maxHeight: 72 });
  expect(Image.generateBlurhashAsync).toHaveBeenLastCalledWith(small, [4, 3]);
  await waitFor(() => expect(small.release).toHaveBeenCalled());
});
