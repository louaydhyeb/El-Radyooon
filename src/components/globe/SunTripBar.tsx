import { StyleSheet, Text, View } from 'react-native';
import { useT } from '../../i18n';
import { colors, fonts, radii } from '../../theme/tokens';
import { Icon } from '../Icon';
import { PressableScale } from '../PressableScale';

type Props = {
  /** null while looking for the first place. */
  sunrise: boolean | null;
  leftMs: number;
  minutes: number;
  onChangeMinutes: () => void;
  onNext: () => void;
  onStop: () => void;
};

const MAX_FONT_SCALE = 1.3;

function clock(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function SunTripBar({ sunrise, leftMs, minutes, onChangeMinutes, onNext, onStop }: Props) {
  const t = useT();
  const moment =
    sunrise == null ? t('trip.searching') : sunrise ? t('trip.sunrise') : t('trip.morning');

  return (
    <View style={styles.bar}>
      <Icon name="wb-twilight" size={22} color={colors.dawn} />
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {t('trip.title')}
        </Text>
        <Text style={styles.moment} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {sunrise == null ? moment : `${moment} · ${clock(leftMs)}`}
        </Text>
      </View>
      <PressableScale
        onPress={onChangeMinutes}
        accessibilityRole="button"
        accessibilityLabel={t('trip.duration', { count: minutes })}
        style={styles.minutes}
      >
        <Text style={styles.minutesText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {t('trip.minutes', { count: minutes })}
        </Text>
      </PressableScale>
      <PressableScale
        onPress={onNext}
        accessibilityRole="button"
        accessibilityLabel={t('trip.next')}
        style={styles.action}
      >
        <Icon name="skip-next" size={24} color={colors.onSurface} />
      </PressableScale>
      <PressableScale
        onPress={onStop}
        accessibilityRole="button"
        accessibilityLabel={t('trip.stop')}
        style={styles.action}
      >
        <Icon name="stop" size={24} color={colors.onSurface} />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingLeft: 14,
    paddingRight: 6,
    gap: 4,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(255,179,102,0.28)',
    backgroundColor: 'rgba(36,28,24,0.92)',
  },
  text: {
    flex: 1,
    minWidth: 0,
    marginLeft: 8,
  },
  title: {
    fontFamily: fonts.outfit.bold,
    fontSize: 14,
    color: colors.onSurface,
    textAlign: 'left',
  },
  moment: {
    fontFamily: fonts.hanken.regular,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    textAlign: 'left',
    fontVariant: ['tabular-nums'],
  },
  minutes: {
    minHeight: 44,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  minutesText: {
    fontFamily: fonts.hanken.semibold,
    fontSize: 13,
    color: colors.dawn,
  },
  action: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
