import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import PagerView from 'react-native-pager-view';
import type { FlashListRef } from '@shopify/flash-list';
import { WarningCircle } from 'phosphor-react-native';
import { color, radius, space } from '@theme';
import { EmptyState, Text, TopBar } from '@ui';
import { useReaderStore } from '@stores/readerStore';
import { useChapterData } from '@queries/reader';
import { useMangaDetail } from '@queries/manga';
import { usePageLoader } from '@reader/usePageLoader';
import { useChapterNavigation } from '@reader/useChapterNavigation';
import { PagedViewer } from '@reader/PagedViewer';
import { WebtoonViewer } from '@reader/WebtoonViewer';
import { ReaderOverlay } from '@reader/ReaderOverlay';
import { useKeepScreenOn } from '@reader/useKeepScreenOn';

export default function ReaderScreen() {
  const { mangaId, chapterId } = useLocalSearchParams<{
    mangaId: string;
    chapterId: string;
  }>();

  const numericChapterId = parseInt(chapterId, 10);
  const pagerRef = useRef<PagerView>(null);
  const webtoonRef = useRef<FlashListRef<any>>(null);

  const {
    readingMode,
    scaleType,
    currentPage,
    preloadCount,
    backgroundColor,
    fullscreen,
    showPageNumber,
    keepScreenOn,
    connectPages,
    isOverlayVisible,
    openChapter,
    closeChapter,
    setCurrentPage,
    setTotalPages,
    toggleOverlay,
  } = useReaderStore();

  // Keep screen on while reading
  useKeepScreenOn(keepScreenOn);

  // Fetch chapter + manga data from DB
  const { data: chapter, isLoading: chapterLoading } = useChapterData(numericChapterId);

  // Fetch pages from extension (or local storage if downloaded)
  // Parse mangaId from route params as fallback if chapter data not yet loaded
  const numericMangaId = parseInt(mangaId, 10);
  const { data: manga } = useMangaDetail(chapter?.mangaId ?? numericMangaId);
  const { pages, totalPages, isLoading: pagesLoading, error, retryPage, reload, markPageError, isOfflineChecking } = usePageLoader(
    chapter?.sourceId ?? '',
    numericChapterId,
    currentPage,
    preloadCount,
    chapter?.mangaId ?? numericMangaId,
  );

  // Chapter navigation (progress saving, adjacent chapters)
  const {
    prevChapter,
    nextChapter,
    navigateToChapter,
    handlePageChange: onNavPageChange,
  } = useChapterNavigation({
    chapterId: numericChapterId,
    mangaId: chapter?.mangaId ?? 0,
    sourceId: chapter?.sourceId ?? '',
    currentPage,
    totalPages,
    smartDownloads: manga?.smartDownloads ?? false,
  });

  // Reset state immediately when chapterId route param changes
  useEffect(() => {
    setCurrentPage(0);
    setTotalPages(0);
  }, [numericChapterId]);

  // Open chapter in store when data arrives
  useEffect(() => {
    if (chapter) {
      openChapter(chapter.id, chapter.mangaId, chapter.lastPageRead);
    }
  }, [chapter?.id]);

  // Sync total pages
  useEffect(() => {
    if (totalPages > 0) {
      setTotalPages(totalPages);
    }
  }, [totalPages]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      closeChapter();
    };
  }, []);

  const handlePageChange = useCallback(
    (page: number) => {
      setCurrentPage(page);
      onNavPageChange(page);
    },
    [setCurrentPage, onNavPageChange],
  );

  const handleSeekPage = useCallback(
    (page: number) => {
      if (readingMode === 'webtoon') {
        // +1 for prev transition item
        webtoonRef.current?.scrollToIndex({ index: page + 1, animated: true });
      } else {
        // +1 for prev transition page in PagerView
        pagerRef.current?.setPage(page + 1);
      }
      setCurrentPage(page);
    },
    [setCurrentPage, readingMode],
  );

  const handleLongPress = useCallback(() => {
    toggleOverlay();
  }, [toggleOverlay]);

  if (chapterLoading || isOfflineChecking || (pagesLoading && pages.length === 0)) {
    return (
      <View style={styles.screen}>
        <TopBar title={chapter?.name} />
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={color.paper} accessibilityLabel="Loading chapter" />
        </View>
      </View>
    );
  }

  if (error || !chapter) {
    return (
      <View style={styles.screen}>
        <TopBar title={chapter?.name} />
        <EmptyState
          icon={WarningCircle}
          title="This chapter did not load"
          message={error?.message ?? 'It is no longer in your library.'}
          action={chapter ? { label: 'Try again', onPress: () => reload() } : undefined}
        />
      </View>
    );
  }

  return (
    <>
      <StatusBar hidden={fullscreen && !isOverlayVisible} />
      <View style={[styles.reader, { backgroundColor }]}>
        {readingMode === 'webtoon' ? (
          <WebtoonViewer
            ref={webtoonRef}
            pages={pages}
            currentPage={currentPage}
            initialPage={chapter.lastPageRead}
            currentChapterName={chapter.name}
            prevChapter={prevChapter}
            nextChapter={nextChapter}
            onPageChange={handlePageChange}
            onRetryPage={retryPage}
            onImageError={markPageError}
            onCenterTap={toggleOverlay}
            onLongPress={handleLongPress}
            onChapterNavigate={navigateToChapter}
            connectPages={connectPages}
          />
        ) : (
          <PagedViewer
            ref={pagerRef}
            pages={pages}
            currentPage={currentPage}
            initialPage={chapter.lastPageRead}
            readingMode={readingMode}
            scaleType={scaleType}
            currentChapterName={chapter.name}
            prevChapter={prevChapter}
            nextChapter={nextChapter}
            onPageChange={handlePageChange}
            onRetryPage={retryPage}
            onImageError={markPageError}
            onCenterTap={toggleOverlay}
            onLongPress={handleLongPress}
            onChapterNavigate={navigateToChapter}
          />
        )}

        {/* Page number indicator */}
        {showPageNumber && totalPages > 0 && !isOverlayVisible && (
          <View style={styles.pageIndicator}>
            <Text variant="label" style={styles.pageIndicatorText}>
              {currentPage + 1} / {totalPages}
            </Text>
          </View>
        )}

        <ReaderOverlay
          chapterName={chapter.name}
          mangaTitle={manga?.title ?? ''}
          currentPage={currentPage}
          totalPages={totalPages}
          pages={pages}
          prevChapter={prevChapter}
          nextChapter={nextChapter}
          onSeekPage={handleSeekPage}
          onChapterNavigate={navigateToChapter}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  reader: { flex: 1 },
  pageIndicator: {
    position: 'absolute',
    bottom: space.lg,
    right: space.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.full,
    backgroundColor: color.overlay,
  },
  pageIndicatorText: { fontVariant: ['tabular-nums'] },
});
