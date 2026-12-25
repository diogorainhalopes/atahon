import { Easing, FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

/**
 * Reanimated jumps to the end of every timing, spring and layout animation when Android's
 * "Remove animations" is on, so nothing here needs its own reduced-motion branch.
 */
export const duration = { fast: 120, base: 200, slow: 320 } as const;

export const ease = {
  /** Arrivals: quick off the mark, then a long settle. */
  out: Easing.bezier(0.16, 1, 0.3, 1),
  /** Departures. */
  in: Easing.bezier(0.5, 0, 0.9, 0.4),
} as const;

export const spring = {
  /** Things a finger lets go of, and indicators that slide. Settles without a bounce. */
  slide: { damping: 34, stiffness: 380, mass: 0.9 },
  /** Press feedback. */
  press: { damping: 22, stiffness: 520, mass: 0.5 },
} as const;

/** For rows that enter, leave or move when a list changes. */
export const listMotion = {
  entering: FadeIn.duration(duration.base),
  exiting: FadeOut.duration(duration.fast),
  layout: LinearTransition.duration(260).easing(Easing.bezier(0.16, 1, 0.3, 1)),
} as const;
