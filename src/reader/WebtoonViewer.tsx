import { forwardRef, useCallback, useImperativeHandle, useRef } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { FlashList, type FlashListRef, type ViewToken } from '@shopify/flash-list';
import type { Chapter } from '@db/schema';
import type { ReaderPage } from './types';
import { ContinuousPageImage } from './ContinuousPageImage';
import { ChapterTransitionPage } from './ChapterTransitionPage';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
/** Without a layout change for this long, movement comes from the reader, also when it is not a drag (TalkBack, a mouse). */
const SETTLED_MS = 1000;

export interface WebtoonViewerRef {
  seekTo: (page: number) => void;
}

type ListItem =
  | { type: 'transition'; direction: 'prev' | 'next'; key: string }
  | { type: 'page'; page: ReaderPage; key: string };

interface WebtoonViewerProps {
  pages: ReaderPage[];
  currentPage: number;
  initialPage: number;
  currentChapterName: string;
  prevChapter: Chapter | null;
  nextChapter: Chapter | null;
  onPageChange: (page: number) => void;
  onRetryPage: (index: number) => void;
  onImageError: (index: number) => void;
  onCenterTap?: () => void;
  onLongPress?: () => void;
  onChapterNavigate: (chapterId: number) => void;
  connectPages?: boolean;
}

export const WebtoonViewer = forwardRef<WebtoonViewerRef, WebtoonViewerProps>(function WebtoonViewer(
  {
    pages,
    initialPage,
    currentChapterName,
    prevChapter,
    nextChapter,
    onPageChange,
    onRetryPage,
    onImageError,
    onCenterTap,
    onLongPress,
    onChapterNavigate,
    connectPages,
  },
  ref,
) {
  const listRef = useRef<FlashListRef<ListItem>>(null);
  // Pages change height as their pictures load, which moves the list away from the page it opened on.
  // Until the reader moves, that page is held in place and nothing counts as reading.
  const moved = useRef(false);
  const lastLayout = useRef(Date.now());

  const holdOpeningPage = useCallback(() => {
    lastLayout.current = Date.now();
    if (moved.current) return;
    const layout = listRef.current?.getLayout(initialPage + 1);
    if (layout) listRef.current?.scrollToOffset({ offset: layout.y, animated: false, skipFirstItemOffset: false });
  }, [initialPage]);

  const startMoving = useCallback(() => {
    moved.current = true;
  }, []);

  useImperativeHandle(ref, () => ({
    seekTo: (page) => {
      moved.current = true;
      // The first item is the way to the previous chapter.
      listRef.current?.scrollToIndex({ index: page + 1, animated: true });
    },
  }));

  // Build data array with transition pages
  const data: ListItem[] = [
    { type: 'transition', direction: 'prev', key: 'transition-prev' },
    ...pages.map((page) => ({
      type: 'page' as const,
      page,
      key: `page-${page.index}`,
    })),
    { type: 'transition', direction: 'next', key: 'transition-next' },
  ];

  const renderItem = useCallback(
    ({ item }: { item: ListItem }) => {
      if (item.type === 'transition') {
        return (
          <View style={styles.transitionContainer}>
            <ChapterTransitionPage
              direction={item.direction}
              currentChapterName={currentChapterName}
              targetChapter={item.direction === 'prev' ? prevChapter : nextChapter}
              onNavigate={() => {
                const target = item.direction === 'prev' ? prevChapter : nextChapter;
                if (target) onChapterNavigate(target.id);
              }}
            />
          </View>
        );
      }

      return (
        <ContinuousPageImage
          page={item.page}
          connectPages={connectPages}
          onRetry={onRetryPage}
          onImageError={onImageError}
          onTap={onCenterTap}
          onLongPress={onLongPress}
        />
      );
    },
    [currentChapterName, prevChapter, nextChapter, onRetryPage, onImageError, onCenterTap, onLongPress, onChapterNavigate, connectPages],
  );

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<ListItem>[] }) => {
      if (!moved.current && Date.now() - lastLayout.current < SETTLED_MS) return;
      moved.current = true;
      const firstPage = viewableItems.find((v) => v.item.type === 'page');
      if (firstPage && firstPage.item.type === 'page') {
        onPageChange(firstPage.item.page.index);
      }
    },
    [onPageChange],
  );

  return (
    <FlashList
      ref={listRef}
      data={data}
      renderItem={renderItem}
      keyExtractor={(item) => item.key}
      initialScrollIndex={initialPage + 1}
      viewabilityConfig={{ itemVisiblePercentThreshold: 50 }}
      onViewableItemsChanged={onViewableItemsChanged}
      onContentSizeChange={holdOpeningPage}
      onScrollBeginDrag={startMoving}
      showsVerticalScrollIndicator={false}
      getItemType={(item) => item.type}
    />
  );
});

const styles = StyleSheet.create({
  transitionContainer: {
    height: SCREEN_HEIGHT,
  },
});
