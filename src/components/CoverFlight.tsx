import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { create } from 'zustand';
import type { Manga } from '@db/schema';
import { COVER_RATIO, ease, radius, size, space } from '@theme';
import { CoverImage } from '@ui';

/**
 * Carries a cover between a grid and the manga screen. Reanimated's shared element transitions are
 * still behind an experimental build flag, and here both ends are known: every cover has the same
 * proportions, and the manga screen always puts its cover in the same place.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
}

interface Flight {
  mangaId: number;
  uri: string;
  sourceId: string;
  from: Rect;
  to: Rect;
  /** Outbound flights wait for the manga screen to have its own cover ready. */
  outbound: boolean;
}

interface FlightState {
  flight: Flight | null;
  arrived: boolean;
  ready: boolean;
  /** Where each open manga's cover came from, for the way back. */
  origins: Map<number, Rect>;
}

const useFlightStore = create<FlightState>(() => ({ flight: null, arrived: false, ready: false, origins: new Map() }));

const GIVE_UP_AFTER = 1200;
export const DETAIL_COVER_WIDTH = 136;

export function detailCoverRect(topInset: number): Rect {
  return { x: space.lg, y: topInset + size.topBar + space.sm, width: DETAIL_COVER_WIDTH };
}

function takeOff(flight: Flight) {
  useFlightStore.setState({ flight, arrived: false, ready: !flight.outbound });
}

/** Opens a manga, with its cover flying there when it is known where the cover is now. */
export function useOpenManga() {
  const router = useRouter();
  const { top } = useSafeAreaInsets();
  const reduced = useReducedMotion();

  return (manga: { id: number; sourceId: string; thumbnailUrl?: string | null }, from?: Rect) => {
    const { origins } = useFlightStore.getState();
    origins.delete(manga.id);
    if (from && manga.thumbnailUrl && !reduced) {
      origins.set(manga.id, from);
      takeOff({ mangaId: manga.id, uri: manga.thumbnailUrl, sourceId: manga.sourceId, from, to: detailCoverRect(top), outbound: true });
    }
    router.push({ pathname: '/manga/[mangaId]', params: { mangaId: manga.id } });
  };
}

/** For the manga screen: hides its cover during the flight, and sends it back when the screen closes. */
export function useCoverLanding({ id: mangaId, sourceId, thumbnailUrl: uri }: Manga) {
  const { top } = useSafeAreaInsets();
  const flying = useFlightStore((s) => s.flight?.mangaId === mangaId);
  return {
    flying,
    onCoverReady: () => {
      if (useFlightStore.getState().flight?.mangaId === mangaId) useFlightStore.setState({ ready: true });
    },
    flyBack: (scrolled: number) => {
      const origin = useFlightStore.getState().origins.get(mangaId);
      const from = detailCoverRect(top);
      if (!origin || !uri || scrolled > from.y) return;
      takeOff({ mangaId, uri, sourceId, from: { ...from, y: from.y - scrolled }, to: origin, outbound: false });
    },
  };
}

/** Rendered once, above every screen. */
export function CoverFlightHost() {
  const flight = useFlightStore((s) => s.flight);
  const landed = useFlightStore((s) => s.arrived && s.ready);

  useEffect(() => {
    if (landed) useFlightStore.setState({ flight: null });
  }, [landed]);

  useEffect(() => {
    if (!flight) return;
    const timer = setTimeout(() => useFlightStore.setState({ flight: null }), GIVE_UP_AFTER);
    return () => clearTimeout(timer);
  }, [flight]);

  return flight && <FlyingCover key={`${flight.mangaId}-${flight.outbound}`} flight={flight} />;
}

const arrive = () => useFlightStore.setState({ arrived: true });

function FlyingCover({ flight: { uri, sourceId, from, to, outbound } }: { flight: Flight }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(1, { duration: outbound ? 380 : 280, easing: ease.out }, (done) => {
      if (done) scheduleOnRN(arrive);
    });
  }, [progress, outbound]);

  // Drawn at its largest size and scaled down, so it stays sharp.
  const width = Math.max(from.width, to.width);
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(progress.value, [0, 1], [from.x, to.x]) },
      { translateY: interpolate(progress.value, [0, 1], [from.y, to.y]) },
      { scale: interpolate(progress.value, [0, 1], [from.width, to.width]) / width },
    ],
  }));

  return (
    <Animated.View pointerEvents="none" style={[styles.cover, { width, height: width * COVER_RATIO }, style]}>
      <CoverImage uri={uri} sourceId={sourceId} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cover: {
    position: 'absolute',
    top: 0,
    left: 0,
    transformOrigin: 'top left',
    borderRadius: radius.cover,
    // No background: the cover it leaves shows through until the image is drawn.
    overflow: 'hidden',
  },
});
