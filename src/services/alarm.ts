import * as Notifications from 'expo-notifications';
import { Alert, AppState, Platform } from 'react-native';
import { canScheduleExactAlarms } from '../../modules/exact-alarm/src';
import { t } from '../i18n';
import { navigationRef } from '../navigation/navigationRef';
import { ALL_WEEKDAYS, formatClock, useAlarmStore, type Alarm } from '../store/alarmStore';
import { useFavoritesStore } from '../store/favoritesStore';
import { usePlayerStore } from '../store/playerStore';
import { useRecentsStore } from '../store/recentsStore';
import { useSettingsStore } from '../store/settingsStore';
import type { RadioStation } from '../types/radio';

export const ALARM_TYPE = 'el-radyooon-alarm';
export const ALARM_CHANNEL = 'el-radyooon-alarm';
export const SNOOZE_MINUTES = 10;

/** Fixed identifier used before several alarms were supported. */
const LEGACY_ALARM_ID = 'el-radyooon-alarm';
const SNOOZE_ID = 'el-radyooon-alarm-snooze';
/** expo-notifications does not allow ":" or "-" in category identifiers. */
const ALARM_CATEGORY = 'elRadyooonAlarm';
const SNOOZE_ACTION = 'snooze';
const MINUTE_MS = 60 * 1000;
const FIRE_MAX_AGE_MS = 3 * MINUTE_MS;
const SNOOZE_MAX_AGE_MS = 30 * MINUTE_MS;

let lastFireAt = 0;
let lastResponseKey: string | null = null;
/** Bumped by a snooze so an alarm still getting ready does not start afterwards. */
let fireToken = 0;
let syncQueue: Promise<void> = Promise.resolve();

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const isAlarm = notification.request.content.data?.type === ALARM_TYPE;
    return {
      shouldPlaySound: isAlarm,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    };
  },
});

function isAlarmNotification(data: unknown): boolean {
  return Boolean(data && typeof data === 'object' && 'type' in data && data.type === ALARM_TYPE);
}

function alarmIdOf(data: unknown): string | null {
  return data && typeof data === 'object' && 'alarmId' in data && typeof data.alarmId === 'string'
    ? data.alarmId
    : null;
}

function findAlarm(alarmId: string | null): Alarm | null {
  const { alarms } = useAlarmStore.getState();
  if (alarmId) {
    return alarms.find((alarm) => alarm.id === alarmId) ?? null;
  }
  // Notifications delivered before the update carry no alarm id.
  return alarms.find((alarm) => alarm.enabled) ?? null;
}

function waitHydrated(): Promise<void> {
  const stores = [
    useAlarmStore,
    usePlayerStore,
    useFavoritesStore,
    useRecentsStore,
    useSettingsStore,
  ] as const;
  return Promise.all(
    stores.map(
      (store) =>
        new Promise<void>((resolve) => {
          if (store.persist.hasHydrated()) {
            resolve();
            return;
          }
          const finish = () => resolve();
          store.persist.onFinishHydration(finish);
          setTimeout(finish, 1500);
        }),
    ),
  ).then(() => undefined);
}

function resolveAlarmStation(stationUuid: string | null): RadioStation | null {
  const current = usePlayerStore.getState().currentStation;
  const recents = useRecentsStore.getState().stations;
  const favorites = useFavoritesStore.getState().stations;
  if (stationUuid) {
    return (
      favorites.find((item) => item.stationuuid === stationUuid) ||
      recents.find((item) => item.stationuuid === stationUuid) ||
      (current?.stationuuid === stationUuid ? current : null) ||
      current ||
      recents[0] ||
      favorites[0] ||
      null
    );
  }
  return current || recents[0] || favorites[0] || null;
}

async function ensureAndroidChannel() {
  if (Platform.OS !== 'android') {
    return;
  }
  // The lint rule can't see enums through this package's re-exports; typecheck can.
  /* eslint-disable import/namespace */
  await Notifications.setNotificationChannelAsync(ALARM_CHANNEL, {
    name: t('alarm.title'),
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    bypassDnd: false,
  });
  /* eslint-enable import/namespace */
}

export async function requestAlarmPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  const status = current.granted
    ? current
    : await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowSound: true, allowBadge: false },
      });
  if (!status.granted) {
    return false;
  }
  await ensureAndroidChannel();
  return true;
}

function alarmContent(alarm: Alarm, time: string): Notifications.NotificationContentInput {
  const station = resolveAlarmStation(alarm.stationUuid);
  return {
    title: t('alarm.notificationTitle'),
    body: station
      ? t('alarm.notificationBody', { name: station.name, time })
      : t('alarm.notificationBodyGeneric', { time }),
    sound: true,
    categoryIdentifier: ALARM_CATEGORY,
    data: { type: ALARM_TYPE, alarmId: alarm.id },
    ...(Platform.OS === 'android'
      ? { priority: Notifications.AndroidNotificationPriority.MAX }
      : {}),
    ...(Platform.OS === 'ios' ? { interruptionLevel: 'timeSensitive' as const } : {}),
  };
}

const androidChannel = Platform.OS === 'android' ? { channelId: ALARM_CHANNEL } : {};

async function scheduleAlarm(alarm: Alarm) {
  const { hour, minute, weekdays } = alarm;
  const content = alarmContent(alarm, formatClock(hour, minute));
  const identifier = `${ALARM_TYPE}-${alarm.id}`;
  if (weekdays.length === ALL_WEEKDAYS.length) {
    await Notifications.scheduleNotificationAsync({
      identifier,
      content,
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        ...androidChannel,
      },
    });
    return;
  }
  for (const weekday of weekdays) {
    await Notifications.scheduleNotificationAsync({
      identifier: `${identifier}-${weekday}`,
      content,
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday,
        hour,
        minute,
        ...androidChannel,
      },
    });
  }
}

async function runSync() {
  await waitHydrated();
  const enabled = useAlarmStore.getState().alarms.filter((alarm) => alarm.enabled);
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const request of scheduled) {
    const isLegacy = request.identifier === LEGACY_ALARM_ID;
    if (!isLegacy && !isAlarmNotification(request.content.data)) {
      continue;
    }
    const alarmId = alarmIdOf(request.content.data);
    const keepSnooze =
      request.identifier === SNOOZE_ID && enabled.some((alarm) => alarm.id === alarmId);
    if (!keepSnooze) {
      await Notifications.cancelScheduledNotificationAsync(request.identifier);
    }
  }
  if (enabled.length === 0) {
    return;
  }
  await ensureAndroidChannel();
  await Notifications.setNotificationCategoryAsync(ALARM_CATEGORY, [
    {
      identifier: SNOOZE_ACTION,
      buttonTitle: t('alarm.snooze', { count: SNOOZE_MINUTES }),
      // JS is not guaranteed to run in the background once the app has been closed.
      options: { opensAppToForeground: true },
    },
  ]);
  for (const alarm of enabled) {
    await scheduleAlarm(alarm);
  }
}

/** Runs one at a time, so overlapping edits cannot leave duplicate notifications behind. */
export function syncAlarmSchedule(): Promise<void> {
  syncQueue = syncQueue.then(runSync).catch((error) => {
    console.warn('Alarm scheduling failed', error);
  });
  return syncQueue;
}

/** When a notification launches the app, the alarm can fire before navigation is mounted. */
function openPlayer(attempts = 20) {
  if (navigationRef.isReady()) {
    navigationRef.navigate('Player');
  } else if (attempts > 0) {
    setTimeout(() => openPlayer(attempts - 1), 250);
  }
}

export async function fireAlarm(alarmId: string | null) {
  const now = Date.now();
  if (now - lastFireAt < 30_000) {
    return;
  }
  lastFireAt = now;
  const token = (fireToken += 1);
  await waitHydrated();
  const alarm = findAlarm(alarmId);
  if (token !== fireToken || !alarm?.enabled) {
    return;
  }
  const station = resolveAlarmStation(alarm.stationUuid);
  if (!station) {
    return;
  }
  const player = usePlayerStore.getState();
  // A trip about to change station would otherwise play over the alarm.
  player.setTravelling(false);
  if (player.currentStation?.stationuuid === station.stationuuid && player.isPlaying) {
    useAlarmStore.getState().setRinging(alarm.id);
    openPlayer();
    return;
  }
  const queue = player.queue.some((item) => item.stationuuid === station.stationuuid)
    ? player.queue
    : [station, ...player.queue];
  const playing = player.playWithFadeIn(station, queue);
  // Starting a station clears the ringing alarm, so mark it once playback has been requested.
  useAlarmStore.getState().setRinging(alarm.id);
  openPlayer();
  await playing;
}

async function dismissAlarmNotifications() {
  const presented = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(
    presented
      .filter((item) => isAlarmNotification(item.request.content.data))
      .map((item) => Notifications.dismissNotificationAsync(item.request.identifier)),
  );
}

export async function snoozeAlarm(alarmId: string | null) {
  fireToken += 1;
  await waitHydrated();
  const alarm = findAlarm(alarmId);
  if (!alarm?.enabled) {
    await usePlayerStore.getState().pause();
    return;
  }
  const date = new Date(Date.now() + SNOOZE_MINUTES * MINUTE_MS);
  const time = formatClock(date.getHours(), date.getMinutes());
  // Schedule before stopping the radio: if this fails, the alarm keeps playing.
  await ensureAndroidChannel();
  await Notifications.scheduleNotificationAsync({
    identifier: SNOOZE_ID,
    content: alarmContent(alarm, time),
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date,
      ...androidChannel,
    },
  });
  await usePlayerStore.getState().pause();
  await dismissAlarmNotifications().catch(() => undefined);
  Alert.alert(t('alarm.snoozedTitle'), t('alarm.snoozedBody', { time }));
}

function handleResponse(event: Notifications.NotificationResponse, maxAge?: number) {
  const { request, date } = event.notification;
  if (!isAlarmNotification(request.content.data)) {
    return;
  }
  // Repeating alarms reuse their identifier, so the date tells one day's tap from the next.
  const key = `${request.identifier}|${date}|${event.actionIdentifier}`;
  if (key === lastResponseKey) {
    return;
  }
  const isSnooze = event.actionIdentifier === SNOOZE_ACTION;
  if (maxAge != null) {
    const occurredAt = date < 1e12 ? date * 1000 : date;
    if (Date.now() - occurredAt > (isSnooze ? SNOOZE_MAX_AGE_MS : maxAge)) {
      return;
    }
  }
  lastResponseKey = key;
  const alarmId = alarmIdOf(request.content.data);
  if (isSnooze) {
    void snoozeAlarm(alarmId).catch((error) => console.warn('Snooze failed', error));
    return;
  }
  void fireAlarm(alarmId);
}

export function startAlarmService(): () => void {
  void syncAlarmSchedule();

  const received = Notifications.addNotificationReceivedListener((notification) => {
    const { data } = notification.request.content;
    if (isAlarmNotification(data)) {
      void fireAlarm(alarmIdOf(data));
    }
  });

  const response = Notifications.addNotificationResponseReceivedListener((event) =>
    handleResponse(event),
  );

  // The response that launched the app can predate the listener above.
  const launchResponse = Notifications.getLastNotificationResponse();
  if (launchResponse) {
    handleResponse(launchResponse, FIRE_MAX_AGE_MS);
  }

  const unsubAlarm = useAlarmStore.subscribe((state, prev) => {
    if (state.alarms === prev.alarms) {
      return;
    }
    void syncAlarmSchedule();
  });

  // Alarms scheduled before exact timing was allowed stay imprecise until scheduled again.
  let wasExact = canScheduleExactAlarms();
  const appState = AppState.addEventListener('change', (state) => {
    if (state !== 'active') {
      return;
    }
    const isExact = canScheduleExactAlarms();
    if (isExact !== wasExact) {
      wasExact = isExact;
      void syncAlarmSchedule();
    }
  });

  const unsubLocale = useSettingsStore.subscribe((state, prev) => {
    if (state.locale === prev.locale) {
      return;
    }
    void syncAlarmSchedule();
  });

  return () => {
    received.remove();
    response.remove();
    unsubAlarm();
    appState.remove();
    unsubLocale();
  };
}
