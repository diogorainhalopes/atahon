import { AndroidHaptics, performAndroidHapticsAsync } from 'expo-haptics';

const EFFECT = {
  hold: AndroidHaptics.Long_Press,
  tick: AndroidHaptics.Clock_Tick,
  on: AndroidHaptics.Confirm,
} as const;

/**
 * Uses the view's own feedback, which needs no VIBRATE permission and follows the system's
 * touch feedback setting.
 */
export function haptic(kind: keyof typeof EFFECT) {
  performAndroidHapticsAsync(EFFECT[kind]).catch(() => {});
}
