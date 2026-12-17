import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage, persist } from 'zustand/middleware';
import { create } from './create';
import { detectDeviceLocale, type AppLocale } from '../i18n/translations';
import { applyLayoutDirection } from '../i18n/rtl';

/** Minutes spent at each stop of "Follow the sun". */
export const TRIP_MINUTES = [1, 3, 10] as const;
export type TripMinutes = (typeof TRIP_MINUTES)[number];

type SettingsState = {
  hideBroken: boolean;
  locale: AppLocale;
  /** The first-launch tutorial was finished or skipped. */
  welcomeSeen: boolean;
  tripMinutes: TripMinutes;
  /** Static between stations on the tuner. */
  tunerStatic: boolean;
  /** The clatter of the song board's letters. */
  boardSound: boolean;
  setHideBroken: (value: boolean) => void;
  setLocale: (locale: AppLocale) => void;
  markWelcomeSeen: () => void;
  setTripMinutes: (minutes: TripMinutes) => void;
  setTunerStatic: (value: boolean) => void;
  setBoardSound: (value: boolean) => void;
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      hideBroken: true,
      locale: detectDeviceLocale(),
      welcomeSeen: false,
      tripMinutes: 3,
      tunerStatic: true,
      boardSound: false,
      setHideBroken: (hideBroken) => set({ hideBroken }),
      setLocale: (locale) => {
        applyLayoutDirection(locale);
        set({ locale });
      },
      markWelcomeSeen: () => set({ welcomeSeen: true }),
      setTripMinutes: (tripMinutes) => set({ tripMinutes }),
      setTunerStatic: (tunerStatic) => set({ tunerStatic }),
      setBoardSound: (boardSound) => set({ boardSound }),
    }),
    {
      name: 'wave-settings',
      version: 6,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: (persisted) => {
        const data = persisted as Partial<SettingsState>;
        const locale: AppLocale = data.locale === 'en' || data.locale === 'ar' ? data.locale : 'fr';
        return {
          hideBroken: data.hideBroken ?? true,
          locale,
          welcomeSeen: data.welcomeSeen ?? false,
          tripMinutes: data.tripMinutes ?? 3,
          tunerStatic: data.tunerStatic ?? true,
          boardSound: data.boardSound ?? false,
        };
      },
      onRehydrateStorage: () => (state) => {
        if (state?.locale) {
          applyLayoutDirection(state.locale);
        }
      },
    },
  ),
);
