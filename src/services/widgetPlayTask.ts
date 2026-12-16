import { usePlayerStore } from '../store/playerStore';
import { useSettingsStore } from '../store/settingsStore';
import { startHomeWidgetSync } from './homeWidget';

/** The name is also in WidgetPlayService.kt. */
export const WIDGET_PLAY_TASK = 'WidgetPlay';

/** Shorter than the native limit, and long enough for a few dead stations to be skipped. */
const START_TIMEOUT_MS = 50_000;

type PersistApi = {
  hasHydrated: () => boolean;
  onFinishHydration: (listener: () => void) => () => void;
};

function hydrated(persist: PersistApi): Promise<void> {
  return new Promise((resolve) => {
    if (persist.hasHydrated()) {
      resolve();
      return;
    }
    const unsubscribe = persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
  });
}

/** Waits for the first sound, or for the player to give up. */
function settled(): Promise<void> {
  return new Promise((resolve) => {
    const isDone = () => {
      const { isPlaying, isBuffering, error } = usePlayerStore.getState();
      return (isPlaying && !isBuffering) || error === 'unavailable';
    };
    if (isDone()) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const timer = setTimeout(finish, START_TIMEOUT_MS);
    const unsubscribe = usePlayerStore.subscribe(() => {
      if (isDone()) {
        finish();
      }
    });
  });
}

/** Plays the last station without opening the app. Android keeps JS timers going until it ends. */
export async function widgetPlayTask(): Promise<void> {
  await Promise.all([hydrated(usePlayerStore.persist), hydrated(useSettingsStore.persist)]);
  startHomeWidgetSync();
  const { currentStation, isPlaying, isBuffering, togglePlay } = usePlayerStore.getState();
  if (!currentStation || isPlaying || isBuffering) {
    return;
  }
  await togglePlay();
  await settled();
}
