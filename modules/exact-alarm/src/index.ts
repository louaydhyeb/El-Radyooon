import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

type ExactAlarmNative = {
  canSchedule: () => boolean;
  openSettings: () => void;
};

const native =
  Platform.OS === 'android' ? requireOptionalNativeModule<ExactAlarmNative>('ExactAlarm') : null;

/** False only when Android would deliver alarms late. Always true where the limit doesn't exist. */
export function canScheduleExactAlarms(): boolean {
  return native?.canSchedule() ?? true;
}

export function openExactAlarmSettings(): void {
  native?.openSettings();
}
