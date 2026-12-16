import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage, persist } from 'zustand/middleware';
import { create } from './create';

/** 1 = Sunday … 7 = Saturday, the numbering expo-notifications uses for weekly triggers. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type Alarm = {
  id: string;
  enabled: boolean;
  hour: number;
  minute: number;
  weekdays: Weekday[];
  /** null plays the last station listened to. */
  stationUuid: string | null;
};

type AlarmState = {
  alarms: Alarm[];
  /** The alarm whose radio is currently playing. Not persisted. */
  ringingId: string | null;
  addAlarm: () => string | null;
  updateAlarm: (id: string, patch: Partial<Omit<Alarm, 'id'>>) => void;
  removeAlarm: (id: string) => void;
  toggleWeekday: (id: string, weekday: Weekday) => void;
  setRinging: (id: string | null) => void;
};

type LegacyAlarm = {
  enabled?: boolean;
  hour?: number;
  minute?: number;
  stationUuid?: string | null;
};

export const ALL_WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/** iOS keeps at most 64 pending notifications: 8 alarms × 7 days leaves room for a snooze. */
export const MAX_ALARMS = 8;

function createAlarmId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const useAlarmStore = create<AlarmState>()(
  persist(
    (set, get) => ({
      alarms: [],
      ringingId: null,
      addAlarm: () => {
        const { alarms } = get();
        if (alarms.length >= MAX_ALARMS) {
          return null;
        }
        const id = createAlarmId();
        set({
          alarms: [
            ...alarms,
            { id, enabled: true, hour: 7, minute: 0, weekdays: ALL_WEEKDAYS, stationUuid: null },
          ],
        });
        return id;
      },
      updateAlarm: (id, patch) =>
        set({
          alarms: get().alarms.map((alarm) => (alarm.id === id ? { ...alarm, ...patch } : alarm)),
        }),
      removeAlarm: (id) => set({ alarms: get().alarms.filter((alarm) => alarm.id !== id) }),
      toggleWeekday: (id, weekday) => {
        const alarm = get().alarms.find((item) => item.id === id);
        if (!alarm) {
          return;
        }
        const weekdays = ALL_WEEKDAYS.filter((day) =>
          day === weekday ? !alarm.weekdays.includes(day) : alarm.weekdays.includes(day),
        );
        if (weekdays.length > 0) {
          get().updateAlarm(id, { weekdays });
        }
      },
      setRinging: (ringingId) => {
        if (get().ringingId !== ringingId) {
          set({ ringingId });
        }
      },
    }),
    {
      name: 'wave-alarm',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ alarms: state.alarms }),
      // Version 0 held a single alarm that rang every day.
      migrate: (persisted) => {
        const legacy = (persisted ?? {}) as LegacyAlarm;
        const alarm: Alarm = {
          id: createAlarmId(),
          enabled: legacy.enabled ?? false,
          hour: legacy.hour ?? 7,
          minute: legacy.minute ?? 0,
          weekdays: ALL_WEEKDAYS,
          stationUuid: legacy.stationUuid ?? null,
        };
        return { alarms: [alarm] };
      },
    },
  ),
);

export function formatClock(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function nextAlarmDate(
  alarm: Pick<Alarm, 'hour' | 'minute' | 'weekdays'>,
  from = new Date(),
): Date {
  const next = new Date(from);
  next.setHours(alarm.hour, alarm.minute, 0, 0);
  // At most a week ahead: today's slot may already have passed.
  for (let offset = 0; offset <= 7; offset += 1) {
    const weekday = (next.getDay() + 1) as Weekday;
    if (next.getTime() > from.getTime() && alarm.weekdays.includes(weekday)) {
      break;
    }
    next.setDate(next.getDate() + 1);
  }
  return next;
}

export function nextEnabledAlarm(alarms: Alarm[], from = new Date()): Alarm | null {
  return alarms
    .filter((alarm) => alarm.enabled)
    .reduce<Alarm | null>(
      (soonest, alarm) =>
        !soonest || nextAlarmDate(alarm, from) < nextAlarmDate(soonest, from) ? alarm : soonest,
      null,
    );
}
