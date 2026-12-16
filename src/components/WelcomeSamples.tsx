import { StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n';
import { formatClock, type Weekday } from '../store/alarmStore';
import { useSettingsStore } from '../store/settingsStore';
import { colors, fonts, radii } from '../theme/tokens';
import { orderedWeekdays, weekdayName } from '../utils/alarmLabel';
import { Icon } from './Icon';

// Drawings for the tutorial: they look like the real screens but do nothing.

const SONGS = [
  { title: 'Midnight Waves', artist: 'Luna Vale', saved: true },
  { title: 'Paper Lanterns', artist: 'The Night Ferry', saved: false },
];
const ALARM_DAYS: Weekday[] = [2, 3, 4, 5, 6];

export function SongsSample() {
  return (
    <View style={styles.list}>
      {SONGS.map((song) => (
        <View key={song.title} style={[styles.card, styles.row, song.saved && styles.cardActive]}>
          <View style={styles.note}>
            <Icon name="music-note" size={22} color={colors.primaryFixed} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={1.2}>
              {song.title}
            </Text>
            <Text style={styles.sub} numberOfLines={1} maxFontSizeMultiplier={1.2}>
              {song.artist}
            </Text>
          </View>
          <Icon
            name={song.saved ? 'bookmark' : 'bookmark-border'}
            size={26}
            color={song.saved ? colors.primaryFixed : colors.onSurfaceVariant}
          />
        </View>
      ))}
    </View>
  );
}

export function AlarmSample() {
  const t = useT();
  const locale = useSettingsStore((s) => s.locale);

  return (
    <View style={[styles.card, styles.cardActive, styles.alarm]}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Text style={styles.clock} maxFontSizeMultiplier={1.2}>
            {formatClock(7, 0)}
          </Text>
          <Text style={styles.sub} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {t('alarm.workDays')}
          </Text>
        </View>
        <Icon name="alarm" size={32} color={colors.primaryFixed} />
      </View>
      <View style={styles.days}>
        {orderedWeekdays(locale).map((weekday) => {
          const active = ALARM_DAYS.includes(weekday);
          return (
            <View key={weekday} style={[styles.day, active && styles.dayActive]}>
              <Text
                style={[styles.dayText, active && styles.dayTextActive]}
                numberOfLines={1}
                adjustsFontSizeToFit
                allowFontScaling={false}
              >
                {weekdayName(weekday, locale)}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    minWidth: 0,
  },
  list: {
    gap: 12,
  },
  card: {
    padding: 16,
    borderRadius: radii.xl,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  cardActive: {
    borderColor: colors.limeBorder,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  note: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.limeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.outfit.semibold,
    fontSize: 17,
    color: colors.onSurface,
    textAlign: 'left',
  },
  sub: {
    fontFamily: fonts.hanken.regular,
    fontSize: 14,
    color: colors.onSurfaceVariant,
    marginTop: 2,
    textAlign: 'left',
  },
  alarm: {
    gap: 16,
  },
  clock: {
    fontFamily: fonts.outfit.bold,
    fontSize: 44,
    color: colors.onSurface,
    textAlign: 'left',
  },
  days: {
    flexDirection: 'row',
    gap: 6,
  },
  day: {
    flex: 1,
    height: 36,
    borderRadius: radii.pill,
    paddingHorizontal: 3,
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayActive: {
    backgroundColor: colors.primaryFixed,
  },
  dayText: {
    fontFamily: fonts.hanken.bold,
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  dayTextActive: {
    color: colors.onPrimaryFixed,
  },
});
