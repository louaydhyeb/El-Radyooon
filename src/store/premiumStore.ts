import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { createJSONStorage, persist } from 'zustand/middleware';
import { create } from './create';
import { useSettingsStore } from './settingsStore';

const DAY_MS = 24 * 60 * 60 * 1000;
export const TRIAL_DAYS = 3;
const TRIAL_MS = TRIAL_DAYS * DAY_MS;
/** How often the date seen is saved during a trial. */
const SEEN_STEP_MS = 60 * 1000;

export type PremiumFeature = 'globe' | 'tuner' | 'board' | 'window';

/** Were free before Premium existed: those who had them keep them. */
const ONCE_FREE: readonly PremiumFeature[] = ['globe', 'tuner'];

/**
 * - `free`: nothing to pay, either because it isn't sold here or because the user always had it
 * - `offer`: the trial hasn't been started
 */
export type PremiumStatus = 'owned' | 'free' | 'trial' | 'offer' | 'ended';

/** Only sold on Android. Elsewhere, and in Expo Go, everything stays open. */
export const premiumSold =
  Platform.OS === 'android' && requireOptionalNativeModule('ExpoIap') != null;

type PremiumState = {
  owned: boolean;
  trialStartedAt: number | null;
  /** The latest date seen during the trial, so setting the clock back doesn't extend it. */
  lastSeenAt: number;
  /** Paid in a way that takes time, such as cash in a shop. Unlocks nothing until completed. */
  pending: boolean;
  /** As Google writes it, in the user's currency. Null until the store answers. */
  price: string | null;
  startTrial: () => void;
  /** Notes the date. Called when the app comes back and on every change of screen. */
  noteDate: () => void;
};

export const usePremiumStore = create<PremiumState>()(
  persist(
    (set, get) => ({
      owned: false,
      trialStartedAt: null,
      lastSeenAt: 0,
      pending: false,
      price: null,
      startTrial: () => {
        // Before the saved state is loaded, a trial already used would look new.
        if (usePremiumStore.persist.hasHydrated() && get().trialStartedAt == null) {
          const now = Date.now();
          set({ trialStartedAt: now, lastSeenAt: now });
        }
      },
      noteDate: () => {
        const now = Date.now();
        if (get().trialStartedAt != null && now - get().lastSeenAt > SEEN_STEP_MS) {
          set({ lastSeenAt: now });
        }
      },
    }),
    {
      name: 'wave-premium',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ owned, trialStartedAt, lastSeenAt }) => ({
        owned,
        trialStartedAt,
        lastSeenAt,
      }),
    },
  ),
);

function trialLeft({ trialStartedAt, lastSeenAt }: PremiumState, now: number): number {
  return trialStartedAt == null
    ? 0
    : Math.max(0, trialStartedAt + TRIAL_MS - Math.max(now, lastSeenAt));
}

/** `feature` is left out for Premium as a whole. `now` defaults to the last date noted. */
function statusOf(
  state: PremiumState,
  onceFree: boolean,
  feature?: PremiumFeature,
  now = 0,
): PremiumStatus {
  if (state.owned) {
    return 'owned';
  }
  if (!premiumSold || (onceFree && feature && ONCE_FREE.includes(feature))) {
    return 'free';
  }
  if (state.trialStartedAt == null) {
    return 'offer';
  }
  return trialLeft(state, now) > 0 ? 'trial' : 'ended';
}

export function canOpen(feature: PremiumFeature): boolean {
  const { onceFree } = useSettingsStore.getState();
  const status = statusOf(usePremiumStore.getState(), onceFree, feature, Date.now());
  return status === 'owned' || status === 'free' || status === 'trial';
}

export function usePremiumStatus(feature?: PremiumFeature): PremiumStatus {
  const onceFree = useSettingsStore((s) => s.onceFree);
  return usePremiumStore((s) => statusOf(s, onceFree, feature));
}

/** Days left in the trial, counting the one under way. */
export function useTrialDaysLeft(): number {
  return usePremiumStore((s) => Math.ceil(trialLeft(s, 0) / DAY_MS));
}
