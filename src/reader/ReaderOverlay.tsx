import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, SkipBack, SkipForward, SlidersHorizontal } from 'phosphor-react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Chapter } from '@db/schema';
import { color, duration, ease, radius, space, spring } from '@theme';
import { IconButton, Text } from '@ui';
import { useReaderStore } from '@stores/readerStore';
import { haptic } from '@utils/haptics';
import { ReaderSettingsSheet } from './ReaderSettingsSheet';
import type { ReaderPage } from './types';

const HIDE_AFTER = 5000;

interface ReaderOverlayProps {
  mangaTitle: string;
  chapterName: string;
  currentPage: number;
  totalPages: number;
  pages: ReaderPage[];
  prevChapter: Chapter | null;
  nextChapter: Chapter | null;
  onSeekPage: (page: number) => void;
  onChapterNavigate: (chapterId: number) => void;
}

export function ReaderOverlay(props: ReaderOverlayProps) {
  const { mangaTitle, chapterName, currentPage, totalPages, pages, prevChapter, nextChapter, onSeekPage, onChapterNavigate } = props;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const visible = useReaderStore((s) => s.isOverlayVisible);
  const setVisible = useReaderStore((s) => s.setOverlayVisible);
  const blurPreview = useReaderStore((s) => s.scrubberBlur);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** Changes on every touch, which starts the wait again. */
  const [touched, setTouched] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);

  useEffect(() => {
    if (!visible || settingsOpen || scrubbing) return;
    const timer = setTimeout(() => setVisible(false), HIDE_AFTER);
    return () => clearTimeout(timer);
  }, [visible, settingsOpen, scrubbing, touched, setVisible]);

  const shown = useSharedValue(0);
  useEffect(() => {
    shown.value = withTiming(visible ? 1 : 0, {
      duration: visible ? duration.slow : duration.base,
      easing: visible ? ease.out : ease.in,
    });
  }, [visible, shown]);
  const topStyle = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: interpolate(shown.value, [0, 1], [-48, 0]) }],
  }));
  const bottomStyle = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: interpolate(shown.value, [0, 1], [72, 0]) }],
  }));

  const seek = useCallback(
    (page: number) => {
      setTouched((n) => n + 1);
      onSeekPage(page);
    },
    [onSeekPage],
  );

  const hiding = {
    pointerEvents: visible ? 'box-none' : 'none',
    importantForAccessibility: visible ? 'auto' : 'no-hide-descendants',
  } as const;

  return (
    <>
      <Animated.View style={[styles.top, { paddingTop: insets.top }, topStyle]} {...hiding}>
        <IconButton icon={ArrowLeft} label="Back" onPress={() => router.back()} />
        <View style={styles.titles}>
          <Text variant="heading" numberOfLines={1}>
            {chapterName}
          </Text>
          {!!mangaTitle && (
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {mangaTitle}
            </Text>
          )}
        </View>
        <IconButton icon={SlidersHorizontal} label="Reading settings" onPress={() => setSettingsOpen(true)} />
      </Animated.View>

      <Animated.View style={[styles.bottom, { paddingBottom: insets.bottom + space.md }, bottomStyle]} {...hiding}>
        <View style={styles.controls}>
          <IconButton
            icon={SkipBack}
            weight="fill"
            label="Previous chapter"
            disabled={!prevChapter}
            onPress={() => prevChapter && onChapterNavigate(prevChapter.id)}
          />
          {totalPages > 1 ? (
            <Scrubber
              currentPage={currentPage}
              totalPages={totalPages}
              pages={pages}
              blurPreview={blurPreview}
              onScrubbing={setScrubbing}
              onSeek={seek}
            />
          ) : (
            <View style={styles.fill} />
          )}
          <IconButton
            icon={SkipForward}
            weight="fill"
            label="Next chapter"
            disabled={!nextChapter}
            onPress={() => nextChapter && onChapterNavigate(nextChapter.id)}
          />
        </View>
      </Animated.View>

      <ReaderSettingsSheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
}

const PREVIEW = { width: 108, height: 152 };
const THUMB = 22;

interface ScrubberProps {
  currentPage: number;
  totalPages: number;
  pages: ReaderPage[];
  blurPreview: boolean;
  onScrubbing: (scrubbing: boolean) => void;
  onSeek: (page: number) => void;
}

function Scrubber({ currentPage, totalPages, pages, blurPreview, onScrubbing, onSeek }: ScrubberProps) {
  const [width, setWidth] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);
  const last = totalPages - 1;

  const x = useSharedValue(0);
  const held = useSharedValue(0);
  const page = useSharedValue(currentPage);
  const holding = useRef(false);

  useEffect(() => {
    if (width > 0 && !holding.current) x.value = withTiming((currentPage / last) * width, { duration: duration.base });
  }, [currentPage, last, width, x]);

  const hover = useCallback(
    (next: number) => {
      if (!holding.current) onScrubbing(true);
      else haptic('tick');
      holding.current = true;
      setHovered(next);
    },
    [onScrubbing],
  );
  const release = useCallback(
    (final: number) => {
      holding.current = false;
      setHovered(null);
      onScrubbing(false);
      onSeek(final);
    },
    [onScrubbing, onSeek],
  );

  const move = (at: number, first: boolean) => {
    'worklet';
    x.value = Math.max(0, Math.min(width, at));
    const next = Math.round((x.value / width) * last);
    if (!first && next === page.value) return;
    page.value = next;
    scheduleOnRN(hover, next);
  };
  const drag = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => {
      held.value = withSpring(1, spring.press);
      move(e.x, true);
    })
    .onUpdate((e) => move(e.x, false))
    .onFinalize(() => {
      held.value = withTiming(0, { duration: duration.fast });
      scheduleOnRN(release, page.value);
    });

  const fill = useAnimatedStyle(() => ({ width: x.value }));
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value - THUMB / 2 }, { scale: interpolate(held.value, [0, 1], [0.72, 1]) }],
  }));
  const preview = useAnimatedStyle(() => ({
    opacity: held.value,
    transform: [
      { translateX: Math.max(0, Math.min(width - PREVIEW.width, x.value - PREVIEW.width / 2)) },
      { translateY: interpolate(held.value, [0, 1], [20, 0]) },
      { scale: interpolate(held.value, [0, 1], [0.86, 1]) },
    ],
  }));

  const shownPage = pages[hovered ?? currentPage];
  return (
    <View style={styles.scrubber}>
      <Text variant="numeral" style={styles.number} accessible={false}>
        {(hovered ?? currentPage) + 1}
      </Text>
      <GestureDetector gesture={drag}>
        <View
          style={styles.track}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Page"
          accessibilityValue={{ min: 1, max: totalPages, now: currentPage + 1, text: `${currentPage + 1} of ${totalPages}` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) =>
            onSeek(Math.max(0, Math.min(last, currentPage + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))
          }
        >
          <View style={styles.line} />
          <Animated.View style={[styles.line, styles.lineRead, fill]} />
          <Animated.View style={[styles.thumb, thumb]} />
          <Animated.View style={[styles.preview, preview]} pointerEvents="none">
            {shownPage?.state === 'ready' && !!shownPage.imageUrl && (
              <Image
                source={{ uri: shownPage.imageUrl }}
                contentFit="cover"
                blurRadius={blurPreview ? 6 : 0}
                style={StyleSheet.absoluteFill}
                accessible={false}
              />
            )}
            <View style={styles.previewTag}>
              <Text variant="numeral" tone="onPaper">
                {(hovered ?? currentPage) + 1}
              </Text>
            </View>
          </Animated.View>
        </View>
      </GestureDetector>
      <Text variant="numeral" tone="faint" style={styles.number} accessible={false}>
        {totalPages}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.xs,
    paddingBottom: space.sm,
    backgroundColor: color.ink,
  },
  titles: { flex: 1, paddingHorizontal: space.sm },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingTop: space.md, paddingHorizontal: space.md },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 64,
    paddingHorizontal: space.sm,
    borderRadius: radius.full,
    backgroundColor: color.ink,
    borderWidth: 1,
    borderColor: color.line,
  },
  scrubber: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  number: { minWidth: 28, textAlign: 'center' },
  track: { flex: 1, height: 48, justifyContent: 'center' },
  line: { height: 4, borderRadius: radius.full, backgroundColor: color.pressed },
  lineRead: { position: 'absolute', left: 0, backgroundColor: color.paper },
  thumb: { position: 'absolute', width: THUMB, height: THUMB, borderRadius: radius.full, backgroundColor: color.paper },
  preview: {
    position: 'absolute',
    left: 0,
    bottom: 68,
    ...PREVIEW,
    borderRadius: radius.cover,
    overflow: 'hidden',
    transformOrigin: 'bottom',
    backgroundColor: color.raised,
  },
  previewTag: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    minWidth: 36,
    alignItems: 'center',
    paddingHorizontal: space.sm,
    borderTopRightRadius: radius.cover,
    backgroundColor: color.paper,
  },
});
