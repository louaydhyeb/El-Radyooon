import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage, persist } from 'zustand/middleware';
import { create } from './create';
import type { RadioStation } from '../types/radio';

export const LIST_NAME_MAX = 32;

export type StationList = {
  id: string;
  name: string;
  stations: RadioStation[];
  createdAt: number;
};

type ListsState = {
  lists: StationList[];
  hydrated: boolean;
  createList: (name: string) => string | null;
  renameList: (id: string, name: string) => void;
  deleteList: (id: string) => void;
  addStation: (listId: string, station: RadioStation) => void;
  removeStation: (listId: string, uuid: string) => void;
  toggleStation: (listId: string, station: RadioStation) => void;
  listHasStation: (listId: string, uuid: string) => boolean;
};

export function normalizeListName(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, LIST_NAME_MAX);
}

function createListId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function listCountKey(
  count: number,
): 'lists.countZero' | 'lists.countOne' | 'lists.countMany' {
  if (count <= 0) {
    return 'lists.countZero';
  }
  if (count === 1) {
    return 'lists.countOne';
  }
  return 'lists.countMany';
}

export const useListsStore = create<ListsState>()(
  persist(
    (set, get) => ({
      lists: [],
      hydrated: false,
      createList: (raw) => {
        const name = normalizeListName(raw);
        if (!name) {
          return null;
        }
        const id = createListId();
        const list: StationList = { id, name, stations: [], createdAt: Date.now() };
        set({ lists: [list, ...get().lists] });
        return id;
      },
      renameList: (id, raw) => {
        const name = normalizeListName(raw);
        if (!name) {
          return;
        }
        set({
          lists: get().lists.map((list) => (list.id === id ? { ...list, name } : list)),
        });
      },
      deleteList: (id) => set({ lists: get().lists.filter((list) => list.id !== id) }),
      addStation: (listId, station) => {
        set({
          lists: get().lists.map((list) => {
            if (list.id !== listId) {
              return list;
            }
            const rest = list.stations.filter((item) => item.stationuuid !== station.stationuuid);
            return { ...list, stations: [station, ...rest] };
          }),
        });
      },
      removeStation: (listId, uuid) => {
        set({
          lists: get().lists.map((list) =>
            list.id === listId
              ? {
                  ...list,
                  stations: list.stations.filter((item) => item.stationuuid !== uuid),
                }
              : list,
          ),
        });
      },
      toggleStation: (listId, station) => {
        if (get().listHasStation(listId, station.stationuuid)) {
          get().removeStation(listId, station.stationuuid);
          return;
        }
        get().addStation(listId, station);
      },
      listHasStation: (listId, uuid) =>
        Boolean(
          get()
            .lists.find((list) => list.id === listId)
            ?.stations.some((item) => item.stationuuid === uuid),
        ),
    }),
    {
      name: 'wave-lists',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ lists: state.lists }),
      onRehydrateStorage: () => () => {
        useListsStore.setState({ hydrated: true });
      },
    },
  ),
);
