import { memo, useRef } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Check } from '@icons';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { color, duration, radius, space } from '@theme';
import { Cover, Press, Text } from '@ui';
import type { Rect } from './CoverFlight';

/** Sizes for a grid of covers with narrow gutters, for a FlashList with `numColumns`. */
export function useCoverGrid(columns: number) {
  const { width } = useWindowDimensions();
  const edge = space.md - space.gutter / 2;
  return {
    columns,
    coverWidth: Math.floor((width - edge * 2) / columns - space.gutter),
    padding: { paddingHorizontal: edge },
  };
}

interface CoverCardProps {
  title: string;
  uri: string | null | undefined;
  sourceId: string;
  width: number;
  /** Chapters left to read. */
  unread?: number;
  /** Part of the chapters that were read, 0 to 1. */
  progress?: number;
  /** A short state, such as "In library". */
  badge?: string;
  selected?: boolean;
  onPress: (from: Rect) => void;
  onLongPress?: () => void;
}

export const CoverCard = memo(function CoverCard({
  title,
  uri,
  sourceId,
  width,
  unread = 0,
  progress = 0,
  badge,
  selected,
  onPress,
  onLongPress,
}: CoverCardProps) {
  const cover = useRef<View>(null);
  const tag = badge ?? (unread > 0 ? String(unread) : null);

  return (
    <Press
      // `measureInWindow` leaves out the status bar, and the flight is drawn over the whole screen.
      onPress={() => cover.current?.measure((_x, _y, w, _h, x, y) => onPress({ x, y, width: w }))}
      onLongPress={onLongPress}
      accessibilityLabel={[title, unread > 0 && `${unread} unread`, badge].filter(Boolean).join(', ')}
      accessibilityState={{ selected }}
      style={styles.card}
    >
      <View ref={cover} collapsable={false}>
        <Cover uri={uri} sourceId={sourceId} title={title} width={width}>
          {progress > 0 && progress < 1 && (
            <View style={styles.track}>
              <View style={[styles.read, { width: `${progress * 100}%` }]} />
            </View>
          )}
          {tag && !selected && (
            <View style={styles.tag}>
              <Text variant="small" tone="onPaper" maxFontSizeMultiplier={1.2} style={styles.tagText}>
                {tag}
              </Text>
            </View>
          )}
          {selected && (
            <Animated.View
              entering={FadeIn.duration(duration.fast)}
              exiting={FadeOut.duration(duration.fast)}
              style={styles.selected}
            >
              <View style={styles.check}>
                <Check size={18} color={color.onPaper} weight="bold" />
              </View>
            </Animated.View>
          )}
        </Cover>
      </View>
      <Text variant="caption" tone={selected ? 'paper' : 'muted'} numberOfLines={2} style={[styles.title, { width }]}>
        {title}
      </Text>
    </Press>
  );
});

const styles = StyleSheet.create({
  card: { padding: space.gutter / 2, paddingBottom: space.md, gap: 6 },
  // Keeps the title apart from the one under the next cover.
  title: { paddingRight: space.sm },
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: color.overlay },
  read: { height: 4, backgroundColor: color.accent },
  tag: {
    position: 'absolute',
    top: 0,
    left: 0,
    minWidth: 24,
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderBottomRightRadius: radius.cover,
    backgroundColor: color.paper,
  },
  tagText: { fontVariant: ['tabular-nums'] },
  selected: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'flex-end',
    padding: space.sm,
    borderWidth: 3,
    borderRadius: radius.cover,
    borderColor: color.accent,
    backgroundColor: color.scrim,
  },
  check: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: color.accent,
  },
});
