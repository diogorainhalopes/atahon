import { createRef } from 'react';
import { act, render } from '@testing-library/react-native';

const mockList: { props: Record<string, (...args: unknown[]) => void>; scrollToOffset: jest.Mock; scrollToIndex: jest.Mock } = {
  props: {},
  scrollToOffset: jest.fn(),
  scrollToIndex: jest.fn(),
};
jest.mock('@shopify/flash-list', () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual('react');
  return {
    FlashList: forwardRef((props: never, ref: never) => {
      mockList.props = props;
      useImperativeHandle(ref, () => ({ ...mockList, getLayout: (index: number) => ({ y: index * 500 }) }));
      return null;
    }),
  };
});
jest.mock('@reader/ContinuousPageImage', () => ({ ContinuousPageImage: () => null }));
jest.mock('@reader/ChapterTransitionPage', () => ({ ChapterTransitionPage: () => null }));

import { WebtoonViewer, type WebtoonViewerRef } from '@reader/WebtoonViewer';

const pages = Array.from({ length: 57 }, (_, index) => ({ index, state: 'ready' as const }));
const onPageChange = jest.fn();
const viewer = createRef<WebtoonViewerRef>();
const showsPage = (index: number) =>
  act(() => mockList.props.onViewableItemsChanged({ viewableItems: [{ item: { type: 'page', page: pages[index] } }] }));

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  await render(
    <WebtoonViewer
      ref={viewer}
      pages={pages}
      currentPage={18}
      initialPage={18}
      currentChapterName="1"
      prevChapter={null}
      nextChapter={null}
      onPageChange={onPageChange}
      onRetryPage={jest.fn()}
      onImageError={jest.fn()}
      onChapterNavigate={jest.fn()}
    />,
  );
});
afterEach(() => jest.useRealTimers());

it('stays on the page it opened on while pictures load, and does not save another one', () => {
  act(() => mockList.props.onContentSizeChange(400, 9000));
  expect(mockList.scrollToOffset).toHaveBeenCalledWith(expect.objectContaining({ offset: 19 * 500, animated: false }));
  showsPage(31);
  expect(onPageChange).not.toHaveBeenCalled();
});

it('follows the reader once they scroll, and stops holding the page', () => {
  act(() => mockList.props.onScrollBeginDrag());
  showsPage(19);
  expect(onPageChange).toHaveBeenCalledWith(19);
  act(() => mockList.props.onContentSizeChange(400, 9000));
  expect(mockList.scrollToOffset).not.toHaveBeenCalled();
});

it('follows the page slider', () => {
  act(() => viewer.current?.seekTo(40));
  expect(mockList.scrollToIndex).toHaveBeenCalledWith({ index: 41, animated: true });
  showsPage(40);
  expect(onPageChange).toHaveBeenCalledWith(40);
});

it('follows movement without a drag, such as from a screen reader', () => {
  act(() => mockList.props.onContentSizeChange(400, 9000));
  jest.advanceTimersByTime(1500);
  showsPage(20);
  expect(onPageChange).toHaveBeenCalledWith(20);
});
