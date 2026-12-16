import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { UpdateInfo } from '../../modules/app-update/src';
import { create } from './create';

type UpdateState = {
  status: UpdateInfo['status'];
  /** Download progress, 0–1. */
  progress: number;
  /** "Later" was chosen: the restart card stays away until the next launch. */
  postponed: boolean;
  /** Last version refused in Google's panel, and when. The only part that is saved. */
  refused: { versionCode: number; at: number } | null;
  postpone: () => void;
};

export const useUpdateStore = create<UpdateState>()(
  persist(
    (set) => ({
      status: 'none',
      progress: 0,
      postponed: false,
      refused: null,
      postpone: () => set({ postponed: true }),
    }),
    {
      name: 'wave-update',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ refused }) => ({ refused }),
    },
  ),
);
