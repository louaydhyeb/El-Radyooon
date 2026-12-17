import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { audioService } from '../../services/audioService';

const BARS = 12;
/** 30 pictures a second are enough for a landscape, and cost half as much battery. */
const FRAME_MS = 30;
const STALE_MS = 400;
const ATTACK = 0.35;
const RELEASE = 0.12;
/** Keeps the numbers small enough for the shader's precision. */
const TIME_LOOP = 200 * Math.PI;

export type CityLights = { time: number; energy: number; bars: number[] };

const DARK: CityLights = { time: 0, energy: 0, bars: new Array<number>(BARS).fill(0) };

/** The music as city lights. They sway on their own when the sound can't be sampled. */
export function useCityLights(visible: boolean, playing: boolean) {
  const lights = useSharedValue<CityLights>(DARK);
  const heard = useSharedValue<{ energy: number; bars: number[] } | null>(null);
  const silentFor = useSharedValue(STALE_MS);
  const sincePicture = useSharedValue(0);

  useEffect(() => {
    if (!visible || !playing) {
      heard.set(null);
      return;
    }
    return audioService.subscribeSpectrum((frame) => {
      if (frame && AppState.currentState === 'active') {
        heard.set({ energy: frame.energy, bars: [...frame.bars] });
        silentFor.set(0);
      }
    });
  }, [heard, playing, silentFor, visible]);

  const clock = useFrameCallback(({ timeSincePreviousFrame }) => {
    const elapsed = Math.min(timeSincePreviousFrame ?? 0, 100);
    silentFor.set(silentFor.get() + elapsed);
    const waited = sincePicture.get() + elapsed;
    if (waited < FRAME_MS) {
      sincePicture.set(waited);
      return;
    }
    sincePicture.set(0);
    const before = lights.get();
    const time = (before.time + waited / 1000) % TIME_LOOP;
    const sound = heard.get();
    const sampled = sound != null && silentFor.get() < STALE_MS;
    const ease = (from: number, to: number) => from + (to - from) * (to > from ? ATTACK : RELEASE);
    lights.set({
      time,
      energy: ease(
        before.energy,
        !playing ? 0 : sampled ? sound.energy : 0.4 + 0.15 * Math.sin(time),
      ),
      bars: before.bars.map((bar, index) =>
        ease(
          bar,
          !playing
            ? 0
            : sampled
              ? (sound.bars[index] ?? 0)
              : 0.42 + 0.22 * Math.sin(time * (1 + (index % 3)) + index * 1.9),
        ),
      ),
    });
  }, false);

  useEffect(() => {
    clock.setActive(visible);
  }, [clock, visible]);

  return lights;
}
