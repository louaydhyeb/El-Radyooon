import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { createJSONStorage, persist } from 'zustand/middleware';
import { create } from './create';

/** Screens that need El Radyooon+, named after their routes. */
export const PREMIUM_FEATURES = ['Globe', 'Board', 'Tuner', 'Window'] as const;
export type PremiumFeature = (typeof PREMIUM_FEATURES)[number];

/** Openings of each premium screen offered before it asks to buy. */
export const FREE_TRIES = 3;

type PremiumState = {
  /** Google Play reports the purchase. Saved, so the features stay open offline. */
  owned: boolean;
  /** Paid in a way that hasn't cleared yet (cash, bank transfer). */
  pending: boolean;
  /**
   * Installed before El Radyooon+ existed: these users keep everything for free. null until
   * decided, once, on the first launch of a version with this store.
   */
  grandfathered: boolean | null;
  /** Free openings used, per screen. */
  tries: Partial<Record<PremiumFeature, number>>;
  /** Price from the Play Store, in the user's currency. Not saved. */
  price: string | null;
  /** A purchase or a restore is in progress. Not saved. */
  busy: boolean;
};

export const usePremiumStore = create<PremiumState>()(
  persist(
    (): PremiumState => ({
      owned: false,
      pending: false,
      grandfathered: null,
      tries: {},
      price: null,
      busy: false,
    }),
    {
      name: 'wave-premium',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ owned, pending, grandfathered, tries }) => ({
        owned,
        pending,
        grandfathered,
        tries,
      }),
    },
  ),
);

/** Expo Go can't reach Google Play, so nothing is locked there. */
const isExpoGo = Constants.appOwnership === 'expo';

export function isUnlocked(state: Pick<PremiumState, 'owned' | 'grandfathered'>): boolean {
  return isExpoGo || state.owned || state.grandfathered === true;
}

export function triesLeft(state: Pick<PremiumState, 'tries'>, feature: PremiumFeature): number {
  return Math.max(0, FREE_TRIES - (state.tries[feature] ?? 0));
}

/** Uses a free opening when needed. False means the screen must ask to buy instead. */
export function enterFeature(feature: PremiumFeature): boolean {
  const state = usePremiumStore.getState();
  if (isUnlocked(state)) {
    return true;
  }
  const used = state.tries[feature] ?? 0;
  if (used >= FREE_TRIES) {
    return false;
  }
  usePremiumStore.setState({ tries: { ...state.tries, [feature]: used + 1 } });
  return true;
}
