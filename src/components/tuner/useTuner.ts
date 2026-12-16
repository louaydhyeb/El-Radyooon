import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture } from 'react-native-gesture-handler';
import {
  cancelAnimation,
  Easing,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withDecay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { audioService } from '../../services/audioService';
import { firstBand, loadBand, type TunerBand } from '../../services/tunerBands';
import { usePlayerStore, userVolume } from '../../store/playerStore';
import { useSettingsStore } from '../../store/settingsStore';
import type { RadioStation } from '../../types/radio';
import {
  addToDial,
  buildDial,
  MAX_FREQUENCY,
  MIN_FREQUENCY,
  nearestIndex,
  reception,
} from '../../utils/dial';
import { POINTS_PER_MHZ } from './DialCanvas';

const START_FREQUENCY = 98;
const SNAP_MS = 320;
const FADE_IN_MS = 900;
const FADE_OUT_MS = 250;
const NOISE_IN_MS = 180;
const NOISE_OUT_MS = 700;
/** How long the static lasts at least when changing band. */
const BAND_MS = 600;
const DECELERATION = 0.996;
/** The static next to a radio at full volume. */
const NOISE_GAIN = 0.3;
const NOISE_STEPS = 40;
const TICKS_PER_MHZ = 2;
const TICK_MS = 45;

type Status = 'loading' | 'ready' | 'empty' | 'offline';

function currentUuid() {
  return usePlayerStore.getState().currentStation?.stationuuid;
}

type GestureOptions = {
  enabled: boolean;
  frequency: SharedValue<number>;
  byHand: SharedValue<boolean>;
  onGrab: () => void;
  onRest: (frequency: number) => void;
};

/** The callbacks must be stable, or the gesture is rebuilt on every render. */
function useDialGesture({ enabled, frequency, byHand, onGrab, onRest }: GestureOptions) {
  return useMemo(() => {
    const clamp = (value: number) => {
      'worklet';
      return Math.min(MAX_FREQUENCY, Math.max(MIN_FREQUENCY, value));
    };
    return Gesture.Pan()
      .enabled(enabled)
      .minDistance(2)
      .onStart(() => {
        cancelAnimation(frequency);
        byHand.set(true);
        scheduleOnRN(onGrab);
      })
      .onChange((event) => {
        frequency.set(clamp(frequency.get() - event.changeX / POINTS_PER_MHZ));
      })
      .onEnd((event) => {
        frequency.set(
          withDecay(
            {
              velocity: -event.velocityX / POINTS_PER_MHZ,
              deceleration: DECELERATION,
              clamp: [MIN_FREQUENCY, MAX_FREQUENCY],
            },
            (finished) => {
              if (finished) {
                byHand.set(false);
                scheduleOnRN(onRest, frequency.get());
              }
            },
          ),
        );
      });
  }, [byHand, enabled, frequency, onGrab, onRest]);
}

/** Stations on an FM scale: between them there is static, and stopping near one plays it. */
export function useTuner(focused: boolean) {
  const currentStation = usePlayerStore((s) => s.currentStation);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const error = usePlayerStore((s) => s.error);
  const staticOn = useSettingsStore((s) => s.tunerStatic);

  const [band, setBand] = useState<TunerBand>(firstBand);
  const [status, setStatus] = useState<Status>('loading');
  const [stations, setStations] = useState<RadioStation[]>([]);
  /** A radio that isn't on this band but is playing: it gets a place on the dial. */
  const [guest, setGuest] = useState<RadioStation | null>(null);
  /** The dial is being turned, or still turning. */
  const [turning, setTurning] = useState(false);
  /** The dial was moved off the radio that is playing. */
  const [away, setAway] = useState(false);
  /** Index of the station under the needle, or -1. */
  const [near, setNear] = useState(-1);
  const request = useRef(0);
  /** Animations may still report back just after the screen is gone. */
  const left = useRef(false);

  if (
    status !== 'loading' &&
    currentStation &&
    currentStation.stationuuid !== guest?.stationuuid &&
    !stations.some((item) => item.stationuuid === currentStation.stationuuid)
  ) {
    setGuest(currentStation);
  }

  const bandDial = useMemo(() => buildDial(stations), [stations]);
  const dial = useMemo(
    () =>
      guest && !stations.some((item) => item.stationuuid === guest.stationuuid)
        ? addToDial(bandDial, guest)
        : bandDial,
    [bandDial, guest, stations],
  );
  const stops = useMemo(() => dial.map((item) => item.frequency), [dial]);
  const playingAt = dial.findIndex(
    (item) => item.station.stationuuid === currentStation?.stationuuid,
  );

  const frequency = useSharedValue(START_FREQUENCY);
  const tuning = useSharedValue(0);
  const audible = useSharedValue(0);
  /** The needle moves because of a finger, not on its way to a station. */
  const byHand = useSharedValue(false);

  const play = useCallback((station: RadioStation, queue: RadioStation[]) => {
    const player = usePlayerStore.getState();
    const alreadyOn =
      station.stationuuid === currentUuid() &&
      !player.error &&
      (player.isPlaying || player.isBuffering);
    if (alreadyOn) {
      player.undoFadeOut();
    } else {
      void player.playWithFadeIn(station, queue, { source: 'browse', durationMs: FADE_IN_MS });
    }
  }, []);

  const load = useCallback(
    async (next: TunerBand, autoplay: boolean) => {
      const token = ++request.current;
      const before = currentUuid();
      let found: RadioStation[] | null = null;
      try {
        [found] = await Promise.all([
          loadBand(next),
          new Promise((resolve) => setTimeout(resolve, autoplay ? BAND_MS : 0)),
        ]);
      } catch {
        found = null;
      }
      if (token !== request.current) {
        return;
      }
      setStations(found ?? []);
      setStatus(found ? (found.length ? 'ready' : 'empty') : 'offline');
      setAway(false);
      const player = usePlayerStore.getState();
      // An alarm or the lock screen may have chosen another radio in the meantime.
      if (!autoplay || !found?.length || before !== currentUuid()) {
        player.undoFadeOut();
        return;
      }
      const choices = buildDial(found);
      const index = nearestIndex(
        choices.map((item) => item.frequency),
        frequency.get(),
      );
      play(
        choices[index].station,
        choices.map((item) => item.station),
      );
    },
    [frequency, play],
  );

  const [opening] = useState(band);
  useEffect(() => {
    left.current = false;
    void load(opening, false);
    return () => {
      left.current = true;
      // Leaving: a band still loading must not start playing.
      request.current += 1;
      usePlayerStore.getState().undoFadeOut();
      audioService.releaseNoise();
    };
  }, [load, opening]);

  const changeBand = (next: TunerBand) => {
    cancelAnimation(frequency);
    byHand.set(false);
    setBand(next);
    setStatus('loading');
    setStations([]);
    setGuest(null);
    setTurning(false);
    setAway(true);
    void load(next, true);
  };

  const tuneTo = useCallback(
    (index: number) => {
      byHand.set(false);
      setTurning(false);
      setAway(false);
      const item = dial[index];
      if (item) {
        play(
          item.station,
          dial.map((entry) => entry.station),
        );
      }
    },
    [byHand, dial, play],
  );

  const seek = (delta: 1 | -1) => {
    if (!dial.length) {
      return;
    }
    cancelAnimation(frequency);
    const from = !turning && playingAt >= 0 ? playingAt : nearestIndex(stops, frequency.get());
    tuneTo((from + delta + dial.length) % dial.length);
  };

  // The radio fades once, when it is both playing and left behind.
  useEffect(() => {
    if (away && isPlaying) {
      void usePlayerStore.getState().fadeOut(FADE_OUT_MS);
    }
  }, [away, isPlaying]);

  // The needle goes to the radio playing, also when a dead stream was skipped.
  const playingFrequency = playingAt >= 0 ? stops[playingAt] : null;
  useEffect(() => {
    if (!turning && playingFrequency != null) {
      frequency.set(
        withTiming(playingFrequency, { duration: SNAP_MS, easing: Easing.out(Easing.cubic) }),
      );
    }
  }, [frequency, playingFrequency, turning]);

  const searching = status === 'loading' ? away : isBuffering && !error;
  const hissing = focused && (turning || searching);
  const heard = isPlaying && !away;
  useEffect(() => {
    tuning.set(withTiming(hissing ? 1 : 0, { duration: hissing ? NOISE_IN_MS : NOISE_OUT_MS }));
  }, [hissing, tuning]);
  useEffect(() => {
    audible.set(withTiming(heard ? 1 : 0, { duration: heard ? NOISE_OUT_MS : FADE_OUT_MS }));
  }, [audible, heard]);

  const closeness = useDerivedValue(() => reception(stops, frequency.value));
  const signal = useDerivedValue(() => closeness.value * (0.6 + 0.4 * audible.value));
  const noise = useDerivedValue(
    () => tuning.value * (1 - closeness.value * (0.5 + 0.5 * audible.value)),
  );

  const applyNoise = useCallback(
    (level: number) => {
      if (left.current) {
        return;
      }
      const on = staticOn && AppState.currentState !== 'background';
      audioService.setNoise(on ? level * NOISE_GAIN * userVolume() : 0);
    },
    [staticOn],
  );
  useAnimatedReaction(
    () => Math.round(noise.value * NOISE_STEPS) / NOISE_STEPS,
    (level, previous) => {
      if (level !== previous) {
        scheduleOnRN(applyNoise, level);
      }
    },
    [applyNoise],
  );
  // Off screen the animations stop, so the static would go on for ever.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        audioService.setNoise(0);
      } else if (state === 'active') {
        applyNoise(noise.get());
      }
    });
    return () => subscription.remove();
  }, [applyNoise, noise]);

  const onNear = useCallback((index: number, byHand: boolean) => {
    setNear(index);
    if (index >= 0 && byHand) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
  }, []);
  const onTick = useCallback(() => void Haptics.selectionAsync(), []);
  const onGrab = useCallback(() => setTurning(true), []);
  const onLeave = useCallback(() => setAway(true), []);
  const onRest = useCallback(
    (at: number) => {
      if (left.current) {
        return;
      }
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      tuneTo(nearestIndex(stops, at));
    },
    [stops, tuneTo],
  );

  const tickedAt = useSharedValue(0);
  useAnimatedReaction(
    () => (closeness.value > 0 ? nearestIndex(stops, frequency.value) : -1),
    (index, previous) => {
      if (index === previous) {
        return;
      }
      scheduleOnRN(onNear, index, byHand.get());
      if (byHand.get()) {
        scheduleOnRN(onLeave);
      }
    },
    [onLeave, onNear, stops],
  );
  useAnimatedReaction(
    () => Math.floor(frequency.value * TICKS_PER_MHZ),
    (tick, previous) => {
      const now = Date.now();
      if (previous != null && tick !== previous && byHand.get() && now - tickedAt.get() > TICK_MS) {
        tickedAt.set(now);
        scheduleOnRN(onTick);
      }
    },
    [onTick],
  );

  const enabled = status === 'ready' || dial.length > 0;
  const gesture = useDialGesture({ enabled, frequency, byHand, onGrab, onRest });

  return {
    band,
    changeBand,
    status,
    stops,
    frequency,
    signal,
    noise,
    hissing,
    turning,
    /** The station to name: under the needle while turning, otherwise the one playing. */
    shown: dial[turning || playingAt < 0 ? near : playingAt]?.station ?? null,
    gesture,
    seek,
  };
}
