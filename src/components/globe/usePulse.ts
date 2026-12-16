import { useEffect } from 'react';
import { AppState } from 'react-native';
import {
  cancelAnimation,
  Easing,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { audioService } from '../../services/audioService';

const REST = 0.25;
const STALE_MS = 400;

/** Follows the loudness of the radio, or breathes slowly when the sound can't be sampled. */
export function usePulse(active: boolean) {
  const pulse = useSharedValue(REST);

  useEffect(() => {
    if (!active) {
      pulse.set(withTiming(REST, { duration: 300 }));
      return;
    }
    let stale: ReturnType<typeof setTimeout> | undefined;
    let sampled = false;

    const breathe = () => {
      sampled = false;
      pulse.set(
        withRepeat(withTiming(0.8, { duration: 1400, easing: Easing.inOut(Easing.sin) }), -1, true),
      );
    };
    const unsubscribe = audioService.subscribeSpectrum((frame) => {
      if (!frame || AppState.currentState !== 'active') {
        return;
      }
      if (!sampled) {
        sampled = true;
        cancelAnimation(pulse);
      }
      pulse.set(Math.min(1, frame.energy * 1.65));
      clearTimeout(stale);
      stale = setTimeout(breathe, STALE_MS);
    });
    if (!sampled) {
      breathe();
    }

    return () => {
      unsubscribe();
      clearTimeout(stale);
      cancelAnimation(pulse);
    };
  }, [active, pulse]);

  return pulse;
}
