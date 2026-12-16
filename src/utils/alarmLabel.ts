import type { AppLocale, TranslationKey } from '../i18n';
import {
  ALL_WEEKDAYS,
  formatClock,
  nextAlarmDate,
  type Alarm,
  type Weekday,
} from '../store/alarmStore';

type Translate = (key: TranslationKey, vars?: Record<string, string | number>) => string;

const WORK_DAYS: Weekday[] = [2, 3, 4, 5, 6];

/** Weekdays in display order: the week starts on Saturday in Arabic, Monday otherwise. */
export function orderedWeekdays(locale: AppLocale): Weekday[] {
  const start = ALL_WEEKDAYS.indexOf(locale === 'ar' ? 7 : 2);
  return [...ALL_WEEKDAYS.slice(start), ...ALL_WEEKDAYS.slice(0, start)];
}

export function weekdayName(
  weekday: Weekday,
  locale: AppLocale,
  style: 'short' | 'long' = 'short',
): string {
  // 7 January 2024 was a Sunday.
  return new Date(2024, 0, 6 + weekday).toLocaleDateString(locale, { weekday: style });
}

export function weekdaysLabel(weekdays: Weekday[], locale: AppLocale, t: Translate): string {
  if (weekdays.length === ALL_WEEKDAYS.length) {
    return t('alarm.everyDay');
  }
  if (
    weekdays.length === WORK_DAYS.length &&
    WORK_DAYS.every((weekday) => weekdays.includes(weekday))
  ) {
    return t('alarm.workDays');
  }
  return orderedWeekdays(locale)
    .filter((weekday) => weekdays.includes(weekday))
    .map((weekday) => weekdayName(weekday, locale))
    .join(locale === 'ar' ? '، ' : ', ');
}

export function nextAlarmLabel(alarm: Alarm, locale: AppLocale, t: Translate): string {
  const time = formatClock(alarm.hour, alarm.minute);
  const next = nextAlarmDate(alarm);
  const tomorrow = new Date();
  const today = tomorrow.toDateString();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (next.toDateString() === today) {
    return t('alarm.todayAt', { time });
  }
  if (next.toDateString() === tomorrow.toDateString()) {
    return t('alarm.tomorrowAt', { time });
  }
  const day = weekdayName((next.getDay() + 1) as Weekday, locale, 'long');
  return t('alarm.dayAt', { day: day.charAt(0).toUpperCase() + day.slice(1), time });
}
