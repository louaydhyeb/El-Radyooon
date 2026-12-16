import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { loadPlaceStations } from '../../services/globeStations';
import { usePlayerStore } from '../../store/playerStore';
import { TRIP_MINUTES, useSettingsStore } from '../../store/settingsStore';
import { pickMorningPlace, placeAt, type MorningPlace } from '../../utils/globe';

const FLY_MS = 2600;
const FADE_OUT_MS = 1500;
const TICK_MS = 500;
/** How early the next place's stations are fetched. */
const PREPARE_MS = 20_000;
const RETRY_MS = 10_000;
/** Silence that isn't buffering means the radio was paused, possibly outside the app. */
const PAUSED_MS = 1500;
const FIRST_SOUND_MS = 20_000;
const MAX_FAILURES = 3;
const AVOIDED_COUNTRIES = 3;
const KEEP_AWAKE_TAG = 'sun-trip';

type Trip = {
  moving: boolean;
  next: MorningPlace | null;
  preparing: Promise<void> | null;
  retryAt: number;
  visited: Set<number>;
  countries: string[];
  failures: number;
  /** Milliseconds at this stop: with sound, waiting for the first sound, and paused. */
  heard: number;
  waited: number;
  quiet: number;
};

export type GoToResult = 'ready' | 'empty' | 'offline' | 'stale';

type Options = {
  /** False while another screen covers the globe: the trip then waits. */
  focused: boolean;
  goTo: (index: number, duration: number) => Promise<GoToResult>;
  /** The radio was paused or replaced: a place still loading must not start playing. */
  onInterrupted: () => void;
  onOffline: () => void;
};

function newTrip(): Trip {
  return {
    moving: false,
    next: null,
    preparing: null,
    retryAt: 0,
    visited: new Set(),
    countries: [],
    failures: 0,
    heard: 0,
    waited: 0,
    quiet: 0,
  };
}

/** Finds the next place with working stations. `trip.next` stays null when there is none. */
function prepare(trip: Trip): Promise<void> {
  if (trip.next) {
    return Promise.resolve();
  }
  trip.preparing ??= (async () => {
    try {
      for (let attempt = 0; attempt < MAX_FAILURES && !trip.next; attempt += 1) {
        const place = pickMorningPlace(new Date(), trip.visited, trip.countries);
        const stations = await loadPlaceStations(place.index);
        trip.visited.add(place.index);
        if (stations.length) {
          trip.next = place;
        }
      }
    } catch {
      // Offline: the caller tries again later.
    } finally {
      trip.preparing = null;
    }
  })();
  return trip.preparing;
}

/**
 * "Follow the sun": travels from morning to morning until stopped. `playerStore.travelling` says
 * whether a trip is on; the store turns it off when the radio is paused or chosen by hand.
 */
export function useSunTrip({ focused, goTo, onInterrupted, onOffline }: Options) {
  const travelling = usePlayerStore((s) => s.travelling);
  const minutes = useSettingsStore((s) => s.tripMinutes);
  const setTripMinutes = useSettingsStore((s) => s.setTripMinutes);
  const [stop, setStop] = useState<MorningPlace | null>(null);
  const [heard, setHeard] = useState(0);
  const current = useRef<Trip | null>(null);

  const end = useCallback(() => {
    current.current = null;
    setStop(null);
    usePlayerStore.getState().setTravelling(false);
  }, []);

  const fail = useCallback(
    (trip: Trip) => {
      trip.failures += 1;
      trip.retryAt = Date.now() + RETRY_MS;
      // With no first stop there is nothing to listen to while trying again.
      if (trip.failures >= MAX_FAILURES || !trip.countries.length) {
        end();
        usePlayerStore.getState().undoFadeOut();
        onOffline();
      }
    },
    [end, onOffline],
  );

  const leave = useCallback(
    async (trip: Trip) => {
      if (trip.moving) {
        return;
      }
      trip.moving = true;
      await prepare(trip);
      if (trip !== current.current) {
        return;
      }
      const next = trip.next;
      if (!next) {
        trip.moving = false;
        fail(trip);
        return;
      }
      trip.next = null;
      trip.countries = [placeAt(next.index).countrycode, ...trip.countries].slice(
        0,
        AVOIDED_COUNTRIES,
      );
      setStop(next);
      setHeard(0);
      void usePlayerStore.getState().fadeOut(FADE_OUT_MS);
      const result = await goTo(next.index, FLY_MS);
      if (trip !== current.current) {
        return;
      }
      trip.moving = false;
      trip.heard = 0;
      trip.waited = 0;
      trip.quiet = 0;
      if (result !== 'ready') {
        fail(trip);
      }
    },
    [fail, goTo],
  );

  const start = useCallback(() => {
    const trip = newTrip();
    current.current = trip;
    usePlayerStore.getState().setTravelling(true);
    void leave(trip);
  }, [leave]);

  const next = useCallback(() => {
    if (current.current) {
      void leave(current.current);
    }
  }, [leave]);

  const changeMinutes = useCallback(() => {
    const at = TRIP_MINUTES.indexOf(minutes);
    setTripMinutes(TRIP_MINUTES[(at + 1) % TRIP_MINUTES.length]);
    if (current.current) {
      current.current.heard = 0;
      setHeard(0);
    }
  }, [minutes, setTripMinutes]);

  useEffect(
    () =>
      usePlayerStore.subscribe((state) => {
        if (!state.travelling && current.current) {
          current.current = null;
          setStop(null);
          onInterrupted();
        }
      }),
    [onInterrupted],
  );

  useEffect(() => end, [end]);

  const running = travelling && focused;
  useEffect(() => {
    if (!running) {
      return;
    }
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    const stayMs = minutes * 60_000;
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      // Time spent off screen, when timers are frozen, doesn't count.
      const elapsed = Math.min(now - last, TICK_MS * 2);
      last = now;
      const trip = current.current;
      if (!trip || trip.moving || AppState.currentState !== 'active') {
        return;
      }
      const { isPlaying, isBuffering, error } = usePlayerStore.getState();
      if (isPlaying) {
        trip.heard += elapsed;
        trip.quiet = 0;
        trip.failures = 0;
        setHeard(trip.heard);
      } else if (isBuffering) {
        trip.waited += trip.heard ? 0 : elapsed;
        trip.quiet = 0;
      } else {
        trip.quiet += elapsed;
      }
      if (now < trip.retryAt) {
        return;
      }
      if (error || trip.waited >= FIRST_SOUND_MS) {
        trip.waited = 0;
        fail(trip);
        if (trip === current.current) {
          trip.retryAt = 0;
          void leave(trip);
        }
      } else if (trip.quiet >= PAUSED_MS) {
        end();
      } else if (trip.heard >= stayMs) {
        void leave(trip);
      } else if (trip.heard >= stayMs - PREPARE_MS && !trip.next) {
        trip.retryAt = now + RETRY_MS;
        void prepare(trip);
      }
    }, TICK_MS);
    return () => {
      clearInterval(timer);
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [end, fail, leave, minutes, running]);

  return {
    travelling,
    stop,
    minutes,
    leftMs: Math.max(0, minutes * 60_000 - heard),
    start,
    end,
    next,
    changeMinutes,
  };
}
