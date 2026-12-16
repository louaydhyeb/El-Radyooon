import { useMemo, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { canScheduleExactAlarms, openExactAlarmSettings } from '../../modules/exact-alarm/src';
import { EmptyState } from '../components/Feedback';
import { FilterSheet, type SheetOption } from '../components/FilterSheet';
import { Icon } from '../components/Icon';
import { PressableScale } from '../components/PressableScale';
import { useT } from '../i18n';
import { requestAlarmPermission } from '../services/alarm';
import { formatClock, MAX_ALARMS, useAlarmStore, type Alarm } from '../store/alarmStore';
import { useFavoritesStore } from '../store/favoritesStore';
import { usePlayerStore } from '../store/playerStore';
import { useRecentsStore } from '../store/recentsStore';
import { useSettingsStore } from '../store/settingsStore';
import { colors, fonts, radii } from '../theme/tokens';
import { nextAlarmLabel, orderedWeekdays, weekdayName, weekdaysLabel } from '../utils/alarmLabel';

const LAST_STATION = 'last';

function numberOptions(count: number): SheetOption[] {
  return Array.from({ length: count }, (_, value) => ({
    id: String(value),
    label: String(value).padStart(2, '0'),
  }));
}

const HOUR_OPTIONS = numberOptions(24);
const MINUTE_OPTIONS = numberOptions(60);

export function AlarmsScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const t = useT();
  const locale = useSettingsStore((s) => s.locale);
  const alarms = useAlarmStore((s) => s.alarms);
  const addAlarm = useAlarmStore((s) => s.addAlarm);
  const updateAlarm = useAlarmStore((s) => s.updateAlarm);
  const removeAlarm = useAlarmStore((s) => s.removeAlarm);
  const toggleWeekday = useAlarmStore((s) => s.toggleWeekday);
  const favorites = useFavoritesStore((s) => s.stations);
  const recents = useRecentsStore((s) => s.stations);
  const currentStation = usePlayerStore((s) => s.currentStation);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'hour' | 'minute' | 'station' | null>(null);

  const editing = alarms.find((alarm) => alarm.id === editingId) ?? null;

  const stationOptions = useMemo(() => {
    const names = new Map<string, string>();
    for (const station of [...favorites, ...recents, ...(currentStation ? [currentStation] : [])]) {
      if (!names.has(station.stationuuid)) {
        names.set(station.stationuuid, station.name);
      }
    }
    return [
      { id: LAST_STATION, label: t('alarm.lastStation') },
      ...[...names].map(([id, label]) => ({ id, label })),
    ];
  }, [currentStation, favorites, recents, t]);

  const stationLabel = (alarm: Alarm) =>
    stationOptions.find((item) => item.id === alarm.stationUuid)?.label ?? t('alarm.lastStation');

  const ensurePermission = async () => {
    if (await requestAlarmPermission()) {
      return true;
    }
    Alert.alert(t('alarm.permissionTitle'), t('alarm.permissionBody'), [
      { text: t('settings.cancel'), style: 'cancel' },
      { text: t('alarm.openSettings'), onPress: () => void Linking.openSettings() },
    ]);
    return false;
  };

  /** The alarm still works without this, only less punctually, so it never blocks turning it on. */
  const promptForExactTiming = () => {
    if (canScheduleExactAlarms()) {
      return;
    }
    Alert.alert(t('alarm.exactTitle'), t('alarm.exactBody'), [
      { text: t('alarm.exactLater'), style: 'cancel' },
      { text: t('alarm.openSettings'), onPress: openExactAlarmSettings },
    ]);
  };

  const add = async () => {
    if (alarms.length >= MAX_ALARMS) {
      Alert.alert(t('alarm.listTitle'), t('alarm.maxReached', { count: MAX_ALARMS }));
      return;
    }
    if (await ensurePermission()) {
      setEditingId(addAlarm());
      promptForExactTiming();
    }
  };

  const setEnabled = async (alarm: Alarm, enabled: boolean) => {
    if (enabled && !(await ensurePermission())) {
      return;
    }
    updateAlarm(alarm.id, { enabled });
    if (enabled) {
      promptForExactTiming();
    }
  };

  const onSelect = (id: string) => {
    if (!editing) {
      return;
    }
    if (sheet === 'hour') {
      updateAlarm(editing.id, { hour: Number(id) });
    } else if (sheet === 'minute') {
      updateAlarm(editing.id, { minute: Number(id) });
    } else if (sheet === 'station') {
      updateAlarm(editing.id, { stationUuid: id === LAST_STATION ? null : id });
    }
  };

  const renderEditor = (alarm: Alarm) => {
    const [hour, minute] = formatClock(alarm.hour, alarm.minute).split(':');
    return (
      <View style={styles.editor}>
        <View style={styles.timeRow}>
          <PressableScale
            accessibilityLabel={`${t('alarm.hour')} ${hour}`}
            onPress={() => setSheet('hour')}
            style={styles.timeBox}
          >
            <Text style={styles.timeText}>{hour}</Text>
          </PressableScale>
          <Text style={styles.timeText}>:</Text>
          <PressableScale
            accessibilityLabel={`${t('alarm.minute')} ${minute}`}
            onPress={() => setSheet('minute')}
            style={styles.timeBox}
          >
            <Text style={styles.timeText}>{minute}</Text>
          </PressableScale>
        </View>

        <Text style={styles.label}>{t('alarm.repeat')}</Text>
        <View style={styles.days}>
          {orderedWeekdays(locale).map((weekday) => {
            const active = alarm.weekdays.includes(weekday);
            return (
              <PressableScale
                key={weekday}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: active }}
                accessibilityLabel={weekdayName(weekday, locale, 'long')}
                onPress={() => toggleWeekday(alarm.id, weekday)}
                style={[styles.day, active && styles.dayActive]}
              >
                <Text style={[styles.dayText, active && styles.dayTextActive]}>
                  {weekdayName(weekday, locale)}
                </Text>
              </PressableScale>
            );
          })}
        </View>

        <PressableScale style={styles.actionRow} onPress={() => setSheet('station')}>
          <View style={styles.flex}>
            <Text style={styles.label}>{t('alarm.station')}</Text>
            <Text style={styles.stationName} numberOfLines={1}>
              {stationLabel(alarm)}
            </Text>
          </View>
          <Icon name="expand-more" size={20} color={colors.onSurfaceVariant} />
        </PressableScale>

        <PressableScale style={styles.actionRow} onPress={() => removeAlarm(alarm.id)}>
          <Text style={[styles.flex, styles.deleteText]}>{t('alarm.delete')}</Text>
          <Icon name="delete-outline" size={20} color={colors.error} />
        </PressableScale>
      </View>
    );
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <PressableScale onPress={() => navigation.goBack()} style={styles.headerBtn}>
          <Icon name="arrow-back" size={20} color={colors.onSurface} />
        </PressableScale>
        <Text style={styles.headerTitle}>{t('alarm.listTitle')}</Text>
        <PressableScale
          accessibilityLabel={t('alarm.add')}
          onPress={() => void add()}
          style={[styles.headerBtn, styles.addBtn]}
        >
          <Icon name="add" size={20} color={colors.onPrimaryFixed} />
        </PressableScale>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
        <Text style={styles.hint}>{t('alarm.enableHint')}</Text>
        {alarms.length === 0 ? <EmptyState icon="alarm" title={t('alarm.emptyTitle')} /> : null}
        {alarms.map((alarm) => {
          const open = alarm.id === editingId;
          return (
            <View key={alarm.id} style={styles.card}>
              <View style={styles.summary}>
                <PressableScale
                  scale={0.98}
                  accessibilityState={{ expanded: open }}
                  onPress={() => setEditingId(open ? null : alarm.id)}
                  style={styles.flex}
                >
                  <Text style={[styles.clock, !alarm.enabled && styles.clockOff]}>
                    {formatClock(alarm.hour, alarm.minute)}
                  </Text>
                  <Text style={styles.sub} numberOfLines={2}>
                    {weekdaysLabel(alarm.weekdays, locale, t)} • {stationLabel(alarm)}
                  </Text>
                  {alarm.enabled ? (
                    <Text style={styles.next}>{nextAlarmLabel(alarm, locale, t)}</Text>
                  ) : null}
                </PressableScale>
                <Switch
                  accessibilityLabel={`${t('alarm.enable')} ${formatClock(alarm.hour, alarm.minute)}`}
                  value={alarm.enabled}
                  onValueChange={(value) => void setEnabled(alarm, value)}
                  trackColor={{ false: colors.surfaceContainerHigh, true: colors.primaryFixed }}
                  thumbColor={alarm.enabled ? colors.surfaceContainerLowest : colors.white}
                  ios_backgroundColor={colors.surfaceContainerHigh}
                />
              </View>
              {open ? renderEditor(alarm) : null}
            </View>
          );
        })}
      </ScrollView>

      <FilterSheet
        visible={sheet === 'hour'}
        title={t('alarm.hour')}
        options={HOUR_OPTIONS}
        selectedId={editing ? String(editing.hour) : undefined}
        onSelect={onSelect}
        onClose={() => setSheet(null)}
      />
      <FilterSheet
        visible={sheet === 'minute'}
        title={t('alarm.minute')}
        options={MINUTE_OPTIONS}
        selectedId={editing ? String(editing.minute) : undefined}
        onSelect={onSelect}
        onClose={() => setSheet(null)}
      />
      <FilterSheet
        visible={sheet === 'station'}
        title={t('alarm.station')}
        options={stationOptions}
        selectedId={editing?.stationUuid ?? LAST_STATION}
        onSelect={onSelect}
        onClose={() => setSheet(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLowest,
  },
  flex: {
    flex: 1,
    minWidth: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.white05,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    backgroundColor: colors.primaryFixed,
    borderColor: colors.primaryFixed,
  },
  headerTitle: {
    fontFamily: fonts.outfit.bold,
    fontSize: 18,
    color: colors.onSurface,
    textAlign: 'left',
  },
  content: {
    padding: 20,
    gap: 12,
  },
  hint: {
    fontFamily: fonts.hanken.regular,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    textAlign: 'left',
  },
  card: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radii.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  clock: {
    fontFamily: fonts.outfit.bold,
    fontSize: 32,
    color: colors.onSurface,
    textAlign: 'left',
  },
  clockOff: {
    color: colors.white40,
  },
  sub: {
    fontFamily: fonts.hanken.regular,
    fontSize: 13,
    color: colors.onSurfaceVariant,
    textAlign: 'left',
  },
  next: {
    fontFamily: fonts.hanken.medium,
    fontSize: 12,
    color: colors.primaryFixed,
    marginTop: 4,
    textAlign: 'left',
  },
  editor: {
    marginTop: 12,
    gap: 12,
  },
  timeRow: {
    // Clock digits always read left to right, including in Arabic.
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  timeBox: {
    minWidth: 72,
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.limeBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeText: {
    fontFamily: fonts.outfit.bold,
    fontSize: 28,
    color: colors.primaryFixed,
  },
  label: {
    fontFamily: fonts.hanken.medium,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    textAlign: 'left',
  },
  days: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  day: {
    minWidth: 44,
    height: 40,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayActive: {
    backgroundColor: colors.primaryFixed,
    borderColor: colors.primaryFixed,
  },
  dayText: {
    fontFamily: fonts.hanken.bold,
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  dayTextActive: {
    color: colors.onPrimaryFixed,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.white05,
  },
  stationName: {
    fontFamily: fonts.outfit.semibold,
    fontSize: 15,
    color: colors.onSurface,
    marginTop: 2,
    textAlign: 'left',
  },
  deleteText: {
    fontFamily: fonts.hanken.medium,
    fontSize: 14,
    color: colors.error,
    textAlign: 'left',
  },
});
