import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage, persist } from 'zustand/middleware';
import { create } from './create';

export type Song = {
  id: string;
  artist: string;
  title: string;
  stationUuid: string;
  stationName: string;
  heardAt: number;
};

export type SongInput = Omit<Song, 'id' | 'heardAt'>;

type SongsState = {
  history: Song[];
  liked: Song[];
  recordSong: (song: SongInput) => void;
  toggleLiked: (song: SongInput) => void;
  removeFromHistory: (id: string) => void;
  clearHistory: () => void;
};

const MAX_HISTORY = 200;

export function songKey(song: Pick<Song, 'artist' | 'title'>): string {
  return `${song.artist}\n${song.title}`.toLowerCase();
}

function createSong(input: SongInput): Song {
  const heardAt = Date.now();
  return {
    id: `${heardAt.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    artist: input.artist,
    title: input.title,
    stationUuid: input.stationUuid,
    stationName: input.stationName,
    heardAt,
  };
}

export const useSongsStore = create<SongsState>()(
  persist(
    (set, get) => ({
      history: [],
      liked: [],
      recordSong: (input) => {
        const { history } = get();
        // Pausing and resuming re-reads the same title, so compare with this station's latest.
        const latest = history.find((item) => item.stationUuid === input.stationUuid);
        if (latest && songKey(latest) === songKey(input)) {
          return;
        }
        set({ history: [createSong(input), ...history].slice(0, MAX_HISTORY) });
      },
      toggleLiked: (input) => {
        const { liked } = get();
        const key = songKey(input);
        const rest = liked.filter((item) => songKey(item) !== key);
        set({ liked: rest.length < liked.length ? rest : [createSong(input), ...liked] });
      },
      removeFromHistory: (id) => set({ history: get().history.filter((item) => item.id !== id) }),
      clearHistory: () => set({ history: [] }),
    }),
    {
      name: 'wave-songs',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ history: state.history, liked: state.liked }),
    },
  ),
);
