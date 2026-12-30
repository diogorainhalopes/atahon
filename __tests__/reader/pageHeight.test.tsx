import { Dimensions } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View testID="image" {...props} /> };
});
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: jest.requireActual('react-native').View },
  useSharedValue: (value: unknown) => jest.requireActual('react').useRef({ value }).current,
  useAnimatedStyle: () => ({}),
}));
jest.mock('react-native-gesture-handler', () => {
  const gesture: object = new Proxy({}, { get: () => () => gesture });
  return { Gesture: gesture, GestureDetector: ({ children }: { children: React.ReactNode }) => children };
});
jest.mock('@reader/PageLoadingIndicator', () => ({ PageLoadingIndicator: () => null }));
jest.mock('@reader/PageErrorView', () => ({ PageErrorView: () => null }));

import { ContinuousPageImage } from '@reader/ContinuousPageImage';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const show = (page: object) => (
  <ContinuousPageImage page={{ index: 0, state: 'ready', ...page }} onRetry={jest.fn()} onImageError={jest.fn()} />
);
const image = () => screen.getByTestId('image', { includeHiddenElements: true });
const loads = (width: number, height: number) => act(() => image().props.onLoad?.({ source: { width, height } }));

it('has its final height before the image is drawn', async () => {
  await render(show({ imageUrl: 'file:///a', width: 800, height: 1600 }));
  expect(image().props.style.height).toBe(Math.round(SCREEN_WIDTH * 2));
  await loads(400, 801);
  expect(image().props.style.height).toBe(Math.round(SCREEN_WIDTH * 2));
});

it('finds the height while loading when the size is unknown', async () => {
  await render(show({ imageUrl: 'file:///a' }));
  expect(image().props.style.height).toBe(SCREEN_HEIGHT);
  await loads(800, 400);
  expect(image().props.style.height).toBe(Math.round(SCREEN_WIDTH / 2));
});

it('does not keep the height of the page it showed before', async () => {
  await render(show({ imageUrl: 'file:///a' }));
  await loads(800, 400);
  await screen.rerender(show({ index: 1, imageUrl: 'file:///b' }));
  expect(image().props.style.height).toBe(SCREEN_HEIGHT);
});
