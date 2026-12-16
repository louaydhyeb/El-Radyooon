import { useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlobeCard } from '../components/globe/GlobeCard';
import { usePulse } from '../components/globe/usePulse';
import { Icon } from '../components/Icon';
import { PressableScale } from '../components/PressableScale';
import { DialCanvas } from '../components/tuner/DialCanvas';
import { FrequencyReadout } from '../components/tuner/FrequencyReadout';
import { MagicEye } from '../components/tuner/MagicEye';
import { useTuner } from '../components/tuner/useTuner';
import { useT } from '../i18n';
import type { RootStackParamList } from '../navigation/types';
import { availableBands, localCountry, type TunerBand } from '../services/tunerBands';
import { usePlayerStore } from '../store/playerStore';
import { useSettingsStore } from '../store/settingsStore';
import { colors, fonts, radii } from '../theme/tokens';
import { countryName } from '../utils/globe';
import { countryFlag, stationSubtitle } from '../utils/station';

const BUTTON_SIZE = 44;
const MAX_EYE = 360;

export function TunerScreen() {
  const t = useT();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const focused = useIsFocused();
  const locale = useSettingsStore((s) => s.locale);
  const staticOn = useSettingsStore((s) => s.tunerStatic);
  const setStaticOn = useSettingsStore((s) => s.setTunerStatic);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const [bands] = useState(availableBands);
  const [eyeHeight, setEyeHeight] = useState(0);

  const tuner = useTuner(focused);
  const pulse = usePulse(isPlaying && focused);
  const { shown, status, turning } = tuner;

  const bandName = (band: TunerBand) => {
    switch (band) {
      case 'favorites':
        return t('nav.favorites');
      case 'local':
        return `${countryFlag(localCountry())} ${countryName(localCountry(), locale)}`;
      case 'world':
        return t('common.world');
      default:
        return t(`genre.${band}`);
    }
  };

  const hint =
    status === 'offline'
      ? t('globe.offline')
      : status === 'empty'
        ? t('tuner.empty')
        : status === 'loading'
          ? t('tuner.searching')
          : turning
            ? t('tuner.between')
            : t('tuner.howTo');

  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 12) + 12 },
      ]}
    >
      <View style={styles.top}>
        <PressableScale
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t('player.close')}
          style={styles.button}
        >
          <Icon name="close" size={22} color={colors.onSurface} />
        </PressableScale>
        <Text style={styles.title} accessibilityRole="header">
          {t('tuner.title')}
        </Text>
        <PressableScale
          onPress={() => setStaticOn(!staticOn)}
          accessibilityRole="button"
          accessibilityLabel={staticOn ? t('tuner.staticOff') : t('tuner.staticOn')}
          style={styles.button}
        >
          <Icon
            name={staticOn ? 'grain' : 'blur-off'}
            size={22}
            color={staticOn ? colors.primaryFixed : colors.onSurfaceVariant}
          />
        </PressableScale>
      </View>

      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.bands}
        >
          {bands.map((band) => {
            const active = band === tuner.band;
            return (
              <PressableScale
                key={band}
                onPress={() => tuner.changeBand(band)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.band, active && styles.bandActive]}
              >
                <Text style={[styles.bandText, active && styles.bandTextActive]}>
                  {bandName(band)}
                </Text>
              </PressableScale>
            );
          })}
        </ScrollView>
      </View>

      <GestureDetector gesture={tuner.gesture}>
        <View
          collapsable={false}
          style={styles.radio}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t('tuner.title')}
          accessibilityHint={t('tuner.howTo')}
          accessibilityValue={{ text: shown?.name ?? hint }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) =>
            tuner.seek(event.nativeEvent.actionName === 'increment' ? 1 : -1)
          }
        >
          <View
            style={styles.eye}
            onLayout={(event) => setEyeHeight(event.nativeEvent.layout.height)}
          >
            {eyeHeight > 0 ? (
              <MagicEye
                width={width}
                height={Math.min(eyeHeight, MAX_EYE)}
                signal={tuner.signal}
                noise={tuner.noise}
                pulse={pulse}
                alive={focused && (isPlaying || tuner.hissing)}
              />
            ) : null}
          </View>
          <View style={styles.station}>
            <Text style={styles.name} numberOfLines={1}>
              {shown?.name ?? ' '}
            </Text>
            <Text style={styles.details} numberOfLines={1}>
              {shown ? `${countryFlag(shown.countrycode)} ${stationSubtitle(shown)}` : hint}
            </Text>
          </View>
          <DialCanvas width={width} frequency={tuner.frequency} stops={tuner.stops} />
        </View>
      </GestureDetector>

      <View style={styles.seek}>
        <PressableScale
          onPress={() => tuner.seek(-1)}
          accessibilityRole="button"
          accessibilityLabel={t('tuner.previous')}
          style={styles.button}
        >
          <Icon name="skip-previous" size={24} color={colors.onSurface} />
        </PressableScale>
        <FrequencyReadout frequency={tuner.frequency} />
        <PressableScale
          onPress={() => tuner.seek(1)}
          accessibilityRole="button"
          accessibilityLabel={t('tuner.next')}
          style={styles.button}
        >
          <Icon name="skip-next" size={24} color={colors.onSurface} />
        </PressableScale>
      </View>

      <View style={styles.card}>
        <GlobeCard onOpenPlayer={() => navigation.navigate('Player')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLowest,
    gap: 14,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  title: {
    fontFamily: fonts.outfit.semibold,
    fontSize: 18,
    color: colors.onSurface,
  },
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.white10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bands: {
    gap: 8,
    paddingHorizontal: 20,
  },
  band: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  bandActive: {
    backgroundColor: colors.primaryFixed,
    borderColor: colors.primaryFixed,
  },
  bandText: {
    fontFamily: fonts.hanken.bold,
    fontSize: 14,
    color: colors.onSurfaceVariant,
  },
  bandTextActive: {
    color: colors.onPrimaryFixed,
  },
  radio: {
    flex: 1,
    gap: 10,
  },
  eye: {
    flex: 1,
    minHeight: 0,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  station: {
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 4,
  },
  name: {
    fontFamily: fonts.outfit.bold,
    fontSize: 24,
    color: colors.onSurface,
    textAlign: 'center',
  },
  details: {
    fontFamily: fonts.hanken.medium,
    fontSize: 14,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  // A scale reads from left to right in every language.
  seek: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
  },
  card: {
    paddingHorizontal: 16,
  },
});
