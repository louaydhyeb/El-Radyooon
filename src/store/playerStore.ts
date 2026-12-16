import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { createJSONStorage, persist } from 'zustand/middleware';
import { create } from './create';
import { radioBrowserApi } from '../api/radioBrowserApi';
import { audioService } from '../services/audioService';
import { fetchNowPlaying, type NowPlaying } from '../services/icy';
import type { RadioStation } from '../types/radio';
import { streamUrl } from '../utils/station';
import { useAlarmStore } from './alarmStore';
import { useFavoritesStore } from './favoritesStore';
import { useRecentsStore } from './recentsStore';
import { useSongsStore } from './songsStore';

/**
 * 'auto' is a dead-stream skip. 'browse' is the globe: many stations are only passed through, so
 * one counts as listened to (recents, directory click, songs) after BROWSE_COMMIT_MS of sound,
 * and during a trip (`travelling`) only the one playing when it ends.
 */
type PlaySource = 'user' | 'auto' | 'browse';
type FadeOptions = { source?: PlaySource; durationMs?: number };

type PlayerState = {
  currentStation: RadioStation | null;
  queue: RadioStation[];
  isPlaying: boolean;
  isBuffering: boolean;
  volume: number;
  error: string | null;
  nowPlaying: NowPlaying | null;
  sleepTimerEndsAt: number | null;
  /** The globe is following the sun. Ends when the radio is paused or chosen by hand. */
  travelling: boolean;
  playStation: (
    station: RadioStation,
    queue?: RadioStation[],
    source?: PlaySource,
  ) => Promise<void>;
  togglePlay: () => Promise<void>;
  playNext: () => Promise<void>;
  playPrevious: () => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
  pause: () => Promise<void>;
  /** Starts silent and ramps up to the user's volume. Used by the alarm and the globe. */
  playWithFadeIn: (
    station: RadioStation,
    queue?: RadioStation[],
    options?: FadeOptions,
  ) => Promise<void>;
  /** Fades out the radio about to be replaced by playWithFadeIn(). */
  fadeOut: (durationMs: number) => Promise<void>;
  /** Brings the volume back when nothing replaced the faded radio after all. */
  undoFadeOut: () => void;
  setTravelling: (travelling: boolean) => void;
  setSleepTimer: (minutes: number) => void;
  clearError: () => void;
};

const ICY_POLL_MS = 18_000;
const DEAD_STREAM_MS = 15_000;
const MAX_AUTO_SKIPS = 6;
const FADE_IN_MS = 10_000;
const FADE_STEPS = 16;
const BROWSE_COMMIT_MS = 10_000;
const SOUND_POLL_MS = 60;
const MIN_FADE_TARGET = 0.08;
const DEFAULT_VOLUME = 0.72;

let sleepTimerHandle: ReturnType<typeof setTimeout> | null = null;
let icyTimer: ReturnType<typeof setInterval> | null = null;
let icyAbort: AbortController | null = null;
let icyToken = 0;
let deadWatch: ReturnType<typeof setTimeout> | null = null;
let fadeToken = 0;
/** The user's real volume while a fade-in temporarily lowers it. */
let fadeTarget: number | null = null;
let fadedOut = false;
let wantPlaying = false;
let autoNextLock = false;
/** True while the globe picks stations. Auto-skips then stay within its queue. */
let browsing = false;
/** The browsed station not yet counted as listened to. */
let uncommittedUuid: string | null = null;
let commitTimer: ReturnType<typeof setTimeout> | null = null;
const deadSkip = new Set<string>();

function clearSleepTimerHandle() {
  if (sleepTimerHandle) {
    clearTimeout(sleepTimerHandle);
    sleepTimerHandle = null;
  }
}

function stopIcy() {
  icyToken += 1;
  icyAbort?.abort();
  icyAbort = null;
  if (icyTimer) {
    clearInterval(icyTimer);
    icyTimer = null;
  }
}

function clearDeadWatch() {
  if (deadWatch) {
    clearTimeout(deadWatch);
    deadWatch = null;
  }
}

function clearCommitTimer() {
  if (commitTimer) {
    clearTimeout(commitTimer);
    commitTimer = null;
  }
}

function countAsListened(station: RadioStation) {
  useRecentsStore.getState().addRecent(station);
  void radioBrowserApi.clickStation(station.stationuuid);
}

function saveSong(station: RadioStation, song: NowPlaying) {
  useSongsStore.getState().recordSong({
    ...song,
    stationUuid: station.stationuuid,
    stationName: station.name,
  });
}

function lockScreenFor(station: RadioStation, nowPlaying?: NowPlaying | null) {
  return {
    title: nowPlaying?.title || station.name,
    artist: nowPlaying?.artist || station.country || station.name,
    albumTitle: station.name,
    artworkUrl: station.favicon || undefined,
  };
}

function pickFallbackStation(current: RadioStation, queue: RadioStation[]): RadioStation | null {
  if (queue.length > 1) {
    const index = queue.findIndex((item) => item.stationuuid === current.stationuuid);
    const start = index < 0 ? 0 : index;
    for (let offset = 1; offset < queue.length; offset += 1) {
      const candidate = queue[(start + offset) % queue.length];
      if (candidate && !deadSkip.has(candidate.stationuuid)) {
        return candidate;
      }
    }
  }
  if (browsing) {
    return null;
  }
  const extras = [...useRecentsStore.getState().stations, ...useFavoritesStore.getState().stations];
  for (const station of extras) {
    if (station.stationuuid !== current.stationuuid && !deadSkip.has(station.stationuuid)) {
      return station;
    }
  }
  return null;
}

/** The volume the user chose, also while a fade changes the actual one. */
export function userVolume(): number {
  return fadeTarget ?? usePlayerStore.getState().volume;
}

function delay(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

export const usePlayerStore = create<PlayerState>()(
  persist(
    (set, get) => {
      const handleDeadStream = async () => {
        if (autoNextLock || !wantPlaying) {
          return;
        }
        const { currentStation, queue } = get();
        if (!currentStation) {
          return;
        }
        deadSkip.add(currentStation.stationuuid);
        if (deadSkip.size > MAX_AUTO_SKIPS) {
          wantPlaying = false;
          stopIcy();
          set({ isBuffering: false, isPlaying: false, error: 'unavailable' });
          return;
        }
        const next = pickFallbackStation(currentStation, queue);
        if (!next) {
          wantPlaying = false;
          stopIcy();
          set({ isBuffering: false, isPlaying: false, error: 'unavailable' });
          return;
        }
        autoNextLock = true;
        try {
          await get().playStation(next, queue.length ? queue : undefined, 'auto');
        } finally {
          autoNextLock = false;
        }
      };

      const armDeadWatch = () => {
        clearDeadWatch();
        if (!wantPlaying) {
          return;
        }
        deadWatch = setTimeout(() => {
          void handleDeadStream();
        }, DEAD_STREAM_MS);
      };

      const pollIcy = async (station: RadioStation, token: number) => {
        icyAbort?.abort();
        icyAbort = new AbortController();
        let result: NowPlaying | null = null;
        try {
          result = await fetchNowPlaying(streamUrl(station), station, icyAbort.signal);
        } catch {
          return;
        }
        if (token !== icyToken || get().currentStation?.stationuuid !== station.stationuuid) {
          return;
        }
        if (!result) {
          return;
        }
        const previous = get().nowPlaying;
        if (previous?.artist === result.artist && previous?.title === result.title) {
          return;
        }
        set({ nowPlaying: result });
        if (uncommittedUuid !== station.stationuuid) {
          saveSong(station, result);
        }
        audioService.updateNowPlaying(lockScreenFor(station, result));
      };

      const startIcy = (station: RadioStation) => {
        stopIcy();
        const token = icyToken;
        set({ nowPlaying: null });
        const tick = () => {
          void pollIcy(station, token);
        };
        tick();
        icyTimer = setInterval(tick, ICY_POLL_MS);
      };

      const armCommit = (station: RadioStation) => {
        if (commitTimer || get().travelling || uncommittedUuid !== station.stationuuid) {
          return;
        }
        commitTimer = setTimeout(() => {
          commitTimer = null;
          const { currentStation, isPlaying, nowPlaying } = get();
          if (!isPlaying || currentStation?.stationuuid !== station.stationuuid) {
            return;
          }
          uncommittedUuid = null;
          countAsListened(station);
          if (nowPlaying) {
            saveSong(station, nowPlaying);
          }
        }, BROWSE_COMMIT_MS);
      };

      /**
       * Android freezes JS timers while the app is off screen, but the player keeps reporting its
       * status. So the sleep timer is also checked here, and a fade stuck half-way is finished.
       */
      const catchUpFrozenTimers = () => {
        const { sleepTimerEndsAt } = get();
        if (sleepTimerEndsAt != null && Date.now() >= sleepTimerEndsAt) {
          get().setSleepTimer(0);
          void get().pause();
        }
        if (fadeTarget != null && AppState.currentState === 'background') {
          cancelFade();
        }
      };

      audioService.setStatusHandler((playing, buffering, error) => {
        catchUpFrozenTimers();
        const hadError = Boolean(error);
        const prev = get();
        const nextError = hadError ? 'unavailable' : playing ? null : prev.error;
        if (
          prev.isPlaying !== playing ||
          prev.isBuffering !== buffering ||
          prev.error !== nextError
        ) {
          set({
            isPlaying: playing,
            isBuffering: buffering,
            error: nextError,
          });
        }
        if (playing) {
          clearDeadWatch();
          const station = get().currentStation;
          if (station) {
            deadSkip.delete(station.stationuuid);
            armCommit(station);
          }
          return;
        }
        clearCommitTimer();
        if (!wantPlaying) {
          clearDeadWatch();
          return;
        }
        if (hadError) {
          void handleDeadStream();
          return;
        }
        if (buffering) {
          armDeadWatch();
        }
      });

      /** Ends any fade-in and puts the user's volume back. */
      const cancelFade = () => {
        fadeToken += 1;
        fadedOut = false;
        if (fadeTarget == null) {
          return;
        }
        const volume = fadeTarget;
        fadeTarget = null;
        set({ volume });
        void audioService.setVolume(volume);
      };

      const shift = async (delta: number) => {
        const { queue, currentStation } = get();
        if (!currentStation || queue.length === 0) {
          return;
        }
        const index = queue.findIndex((item) => item.stationuuid === currentStation.stationuuid);
        if (index < 0) {
          return;
        }
        const next = queue[(index + delta + queue.length) % queue.length];
        if (next) {
          await get().playStation(next, queue);
        }
      };

      return {
        currentStation: null,
        queue: [],
        isPlaying: false,
        isBuffering: false,
        volume: DEFAULT_VOLUME,
        error: null,
        nowPlaying: null,
        sleepTimerEndsAt: null,
        travelling: false,

        playStation: async (station, queue, source = 'user') => {
          wantPlaying = true;
          // An auto-skip keeps the fade-in going, so an alarm stays audible on the next station.
          if (source !== 'auto') {
            cancelFade();
            useAlarmStore.getState().setRinging(null);
            deadSkip.clear();
            browsing = source === 'browse';
          }
          clearDeadWatch();
          stopIcy();
          set({
            currentStation: station,
            queue: queue ?? get().queue,
            isBuffering: true,
            isPlaying: false,
            error: null,
            nowPlaying: null,
            travelling: get().travelling && browsing,
          });
          clearCommitTimer();
          uncommittedUuid = browsing ? station.stationuuid : null;
          if (!browsing) {
            countAsListened(station);
          }
          armDeadWatch();
          try {
            await audioService.play(streamUrl(station), lockScreenFor(station));
            await audioService.setVolume(get().volume);
            if (!wantPlaying || get().currentStation?.stationuuid !== station.stationuuid) {
              return;
            }
            startIcy(station);
          } catch {
            set({
              isBuffering: false,
              isPlaying: false,
              error: 'playFailed',
            });
            void handleDeadStream();
          }
        },

        togglePlay: async () => {
          const { currentStation, isPlaying } = get();
          if (!currentStation) {
            return;
          }
          try {
            if (isPlaying) {
              await get().pause();
            } else {
              wantPlaying = true;
              // After an error the player has stopped for good: only loading the stream again helps.
              if (!audioService.isReady() || get().error) {
                await get().playStation(currentStation, get().queue);
                return;
              }
              await audioService.resume();
              set({ isPlaying: true });
              startIcy(currentStation);
            }
          } catch {
            await get().playStation(currentStation, get().queue);
          }
        },

        pause: async () => {
          wantPlaying = false;
          set({ travelling: false });
          clearDeadWatch();
          stopIcy();
          useAlarmStore.getState().setRinging(null);
          await audioService.pause();
          cancelFade();
          set({ isPlaying: false, isBuffering: false });
        },

        playNext: () => shift(1),
        playPrevious: () => shift(-1),

        setVolume: async (volume) => {
          fadeToken += 1;
          fadeTarget = null;
          set({ volume });
          await audioService.setVolume(volume);
        },

        playWithFadeIn: async (
          station,
          queue,
          { source = 'user', durationMs = FADE_IN_MS } = {},
        ) => {
          // Read before the fade is dropped: bringing the old radio back first would be heard.
          const current = fadeTarget ?? get().volume;
          fadeTarget = null;
          cancelFade();
          // An alarm must be heard; a trip must not undo a volume turned down on purpose.
          const target = current > MIN_FADE_TARGET || get().travelling ? current : DEFAULT_VOLUME;
          set({ volume: 0 });
          const started = get().playStation(station, queue, source);
          // playStation cancels fades as it starts, so claim this one right after.
          const token = fadeToken;
          fadeTarget = target;
          await started;
          // A short fade would be over before a slow stream makes a sound.
          while (source === 'browse' && !get().isPlaying) {
            if (token !== fadeToken) {
              return;
            }
            if (!wantPlaying) {
              cancelFade();
              return;
            }
            await delay(SOUND_POLL_MS);
          }
          for (let step = 1; step <= FADE_STEPS; step += 1) {
            if (token !== fadeToken) {
              return;
            }
            const volume = (target * step) / FADE_STEPS;
            set({ volume });
            await audioService.setVolume(volume);
            await delay(durationMs / FADE_STEPS);
          }
          if (token === fadeToken) {
            fadeTarget = null;
          }
        },

        fadeOut: async (durationMs) => {
          cancelFade();
          if (!get().isPlaying) {
            return;
          }
          const token = fadeToken;
          const from = get().volume;
          fadeTarget = from;
          fadedOut = true;
          for (let step = FADE_STEPS - 1; step >= 0; step -= 1) {
            await delay(durationMs / FADE_STEPS);
            if (token !== fadeToken) {
              return;
            }
            const volume = (from * step) / FADE_STEPS;
            set({ volume });
            await audioService.setVolume(volume);
          }
        },

        undoFadeOut: () => {
          if (fadedOut) {
            cancelFade();
          }
        },

        setTravelling: (travelling) => {
          if (travelling === get().travelling) {
            return;
          }
          set({ travelling });
          const { currentStation, isPlaying } = get();
          if (travelling) {
            clearCommitTimer();
          } else if (isPlaying && currentStation) {
            armCommit(currentStation);
          }
        },

        setSleepTimer: (minutes) => {
          clearSleepTimerHandle();
          if (minutes <= 0) {
            set({ sleepTimerEndsAt: null });
            return;
          }
          const endsAt = Date.now() + minutes * 60 * 1000;
          set({ sleepTimerEndsAt: endsAt });
          sleepTimerHandle = setTimeout(
            () => {
              set({ sleepTimerEndsAt: null });
              void get().pause();
            },
            minutes * 60 * 1000,
          );
        },

        clearError: () => set({ error: null }),
      };
    },
    {
      name: 'wave-player',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        currentStation: state.currentStation,
        queue: state.queue,
        // Never persist a half-finished fade-in as the user's volume.
        volume: fadeTarget ?? state.volume,
      }),
    },
  ),
);
