import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FilterSheet } from '../components/FilterSheet';
import { GlobeCanvas, globeRadius } from '../components/globe/GlobeCanvas';
import { GlobeCard } from '../components/globe/GlobeCard';
import { useGlobeGesture, useGlobeView } from '../components/globe/useGlobeControls';
import { SunTripBar } from '../components/globe/SunTripBar';
import { usePulse } from '../components/globe/usePulse';
import { useSunTrip, type GoToResult } from '../components/globe/useSunTrip';
import { Icon } from '../components/Icon';
import { PressableScale } from '../components/PressableScale';
import { useT } from '../i18n';
import type { RootStackParamList } from '../navigation/types';
import { globeStart, loadPlaceStations, placeIndexOf } from '../services/globeStations';
import { usePlayerStore } from '../store/playerStore';
import { useSettingsStore } from '../store/settingsStore';
import { colors, fonts } from '../theme/tokens';
import type { RadioStation } from '../types/radio';
import {
  countryCodes,
  countryName,
  localTime,
  mainPlace,
  nearestPlaces,
  PLACE_COUNT,
  placeAt,
  placeName,
  sunPosition,
} from '../utils/globe';
import { countryFlag } from '../utils/station';

const SNAP_MS = 450;
const JOURNEY_MS = 1800;
/** How long the globe must stay put before its radio starts. */
const SETTLE_MS = 600;
const FADE_MS = 1500;
const CLOCK_MS = 30_000;
const DAWN_MS = 1200;
const LIFT_MS = 400;
const BUTTON_SIZE = 44;
/** Room kept between the place in the middle of the globe and the panel. */
const PLACE_MARGIN = 28;

type Status = 'idle' | 'loading' | 'ready' | 'empty' | 'offline';

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function browse(station: RadioStation, queue: RadioStation[]) {
  void usePlayerStore
    .getState()
    .playWithFadeIn(station, queue, { source: 'browse', durationMs: FADE_MS });
}

export function GlobeScreen() {
  const t = useT();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const focused = useIsFocused();
  const locale = useSettingsStore((s) => s.locale);
  const currentStation = usePlayerStore((s) => s.currentStation);
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const [start] = useState(globeStart);
  const [now, setNow] = useState(() => new Date());
  const [chosen, setChosen] = useState<number | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [stations, setStations] = useState<RadioStation[]>([]);
  const [listOpen, setListOpen] = useState(false);
  const visit = useRef(0);
  const passing = useRef(-1);

  const { view, flyTo } = useGlobeView(start);
  const pulse = usePulse(isPlaying && focused);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), CLOCK_MS);
    return () => {
      clearInterval(timer);
      // Leaving: a place still loading must not start playing.
      visit.current += 1;
      usePlayerStore.getState().undoFadeOut();
    };
  }, []);

  const goTo = useCallback(
    async (index: number, duration: number): Promise<GoToResult> => {
      const token = ++visit.current;
      const place = placeAt(index);
      setChosen(index);
      setStatus('loading');
      flyTo(place, duration);
      let found: RadioStation[] | null = null;
      try {
        [found] = await Promise.all([
          loadPlaceStations(index),
          wait(Math.max(SETTLE_MS, duration + 150)),
        ]);
      } catch {
        found = null;
      }
      if (token !== visit.current) {
        return 'stale';
      }
      if (!found?.length) {
        const result = found ? 'empty' : 'offline';
        setStatus(result);
        usePlayerStore.getState().undoFadeOut();
        return result;
      }
      setStations(found);
      setStatus('ready');
      const player = usePlayerStore.getState();
      const alreadyHere =
        player.isPlaying && placeIndexOf(player.currentStation?.stationuuid) === index;
      if (alreadyHere) {
        player.undoFadeOut();
      } else {
        browse(found[0], found);
      }
      return 'ready';
    },
    [flyTo],
  );

  const onInterrupted = useCallback(() => {
    visit.current += 1;
    usePlayerStore.getState().undoFadeOut();
    setStatus((before) => (before === 'loading' ? 'idle' : before));
  }, []);
  const onOffline = useCallback(() => setStatus('offline'), []);
  const trip = useSunTrip({ focused, goTo, onInterrupted, onOffline });
  const { end: endTrip, travelling } = trip;

  const dawn = useSharedValue(0);
  useEffect(() => {
    dawn.set(withTiming(travelling ? 1 : 0, { duration: DAWN_MS }));
  }, [dawn, travelling]);

  // On small screens the panel would hide the place: the globe moves up as far as it must.
  const bottomInset = Math.max(insets.bottom, 12) + 12;
  const topInset = insets.top + 8;
  const [panelHeight, setPanelHeight] = useState(0);
  const panelTop = height - bottomInset - panelHeight;
  const radius = globeRadius(width, height, 1);
  const overlap = height / 2 + radius - panelTop;
  const roomAbove = height / 2 - radius - topInset - BUTTON_SIZE;
  const lift = Math.max(0, Math.min(overlap, roomAbove), height / 2 + PLACE_MARGIN - panelTop);
  const lifted = useSharedValue(0);
  useEffect(() => {
    lifted.set(withTiming(lift, { duration: LIFT_MS }));
  }, [lift, lifted]);
  const globeStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -lifted.get() }] }));

  /** Somewhere chosen by hand, which ends the trip. */
  const visitPlace = (index: number) => {
    endTrip();
    void goTo(index, JOURNEY_MS);
  };

  const onGrab = useCallback(() => {
    endTrip();
    visit.current += 1;
    usePlayerStore.getState().undoFadeOut();
    setChosen(null);
    setStatus('idle');
  }, [endTrip]);
  const onMove = useCallback((lat: number, lng: number) => {
    const [nearest] = nearestPlaces(lat, lng);
    if (nearest !== passing.current) {
      passing.current = nearest;
      void Haptics.selectionAsync();
    }
  }, []);
  const onRest = useCallback(
    (lat: number, lng: number) => void goTo(nearestPlaces(lat, lng)[0], SNAP_MS),
    [goTo],
  );
  const gesture = useGlobeGesture({ view, width, height, onGrab, onMove, onRest });

  // When every stream here is dead, playback moves on to a nearby place: follow it.
  const playingAt = status === 'ready' ? placeIndexOf(currentStation?.stationuuid) : undefined;
  const shown = chosen == null ? null : (playingAt ?? chosen);
  const place = useMemo(() => (shown == null ? null : placeAt(shown)), [shown]);
  useEffect(() => {
    if (place && shown !== chosen) {
      flyTo(place, SNAP_MS);
    }
  }, [chosen, flyTo, place, shown]);

  const here = useMemo(
    () => stations.filter((station) => placeIndexOf(station.stationuuid) === shown),
    [shown, stations],
  );
  const canSkip = status === 'ready' && here.length > 1;
  const nextHere = () => {
    const at = here.findIndex((item) => item.stationuuid === currentStation?.stationuuid);
    browse(here[(at + 1) % here.length], stations);
  };

  const countries = useMemo(
    () =>
      countryCodes
        .map((code) => ({ id: code, name: countryName(code, locale) }))
        .sort((a, b) => a.name.localeCompare(b.name, locale))
        .map(({ id, name }) => ({ id, label: `${countryFlag(id)} ${name}` })),
    [locale],
  );

  const details = place
    ? [
        place.names ? countryName(place.countrycode, locale) : null,
        localTime(place, now, locale),
        t('globe.stations', { count: place.stationCount }),
      ].filter(Boolean)
    : [];

  return (
    <View style={styles.screen}>
      <GestureDetector gesture={gesture}>
        <View
          collapsable={false}
          accessible
          accessibilityRole="image"
          accessibilityLabel={t('globe.title')}
        >
          <Animated.View style={globeStyle}>
            <GlobeCanvas
              view={view}
              width={width}
              height={height}
              sun={sunPosition(now)}
              target={place}
              pulse={pulse}
              dawn={dawn}
            />
          </Animated.View>
        </View>
      </GestureDetector>

      <View style={[styles.top, { top: topInset }]} pointerEvents="box-none">
        <PressableScale
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t('player.close')}
          style={styles.button}
        >
          <Icon name="close" size={22} color={colors.onSurface} />
        </PressableScale>
        <View style={styles.tools}>
          <PressableScale
            onPress={travelling ? trip.end : trip.start}
            accessibilityRole="button"
            accessibilityLabel={travelling ? t('trip.stop') : t('trip.start')}
            style={[styles.button, travelling && styles.buttonOn]}
          >
            <Icon
              name="wb-twilight"
              size={22}
              color={travelling ? colors.surfaceContainerLowest : colors.dawn}
            />
          </PressableScale>
          <PressableScale
            onPress={() => setListOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('globe.countries')}
            style={styles.button}
          >
            <Icon name="search" size={22} color={colors.onSurface} />
          </PressableScale>
          <PressableScale
            onPress={() => visitPlace(Math.floor(Math.random() * PLACE_COUNT))}
            accessibilityRole="button"
            accessibilityLabel={t('globe.random')}
            style={styles.button}
          >
            <Icon name="casino" size={22} color={colors.primaryFixed} />
          </PressableScale>
        </View>
      </View>

      <View
        style={[styles.bottom, travelling && styles.bottomTight, { bottom: bottomInset }]}
        onLayout={(event) => setPanelHeight(event.nativeEvent.layout.height)}
        pointerEvents="box-none"
      >
        <View pointerEvents="none" accessibilityLiveRegion="polite" style={styles.place}>
          {place ? (
            <>
              <Text style={styles.name} numberOfLines={2}>
                {countryFlag(place.countrycode)} {placeName(place, locale)}
              </Text>
              <Text style={styles.details}>
                {status === 'empty'
                  ? t('globe.empty')
                  : status === 'offline'
                    ? t('globe.offline')
                    : details.join(' · ')}
              </Text>
            </>
          ) : (
            <Text style={styles.details}>{t('globe.howTo')}</Text>
          )}
        </View>
        {travelling ? (
          <SunTripBar
            sunrise={trip.stop?.sunrise ?? null}
            leftMs={trip.leftMs}
            minutes={trip.minutes}
            onChangeMinutes={trip.changeMinutes}
            onNext={trip.next}
            onStop={trip.end}
          />
        ) : null}
        <GlobeCard
          onOpenPlayer={() => navigation.navigate('Player')}
          onNextHere={canSkip ? nextHere : undefined}
        />
      </View>

      <FilterSheet
        visible={listOpen}
        title={t('globe.countries')}
        options={countries}
        selectedId={place?.countrycode}
        searchPlaceholder={t('globe.searchCountry')}
        onSelect={(code) => visitPlace(mainPlace(code))}
        onClose={() => setListOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLowest,
  },
  top: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  tools: {
    flexDirection: 'row',
    gap: 10,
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
  buttonOn: {
    backgroundColor: colors.dawn,
    borderColor: colors.dawn,
  },
  bottom: {
    position: 'absolute',
    left: 16,
    right: 16,
    gap: 20,
  },
  bottomTight: {
    gap: 10,
  },
  place: {
    alignItems: 'center',
    gap: 4,
  },
  name: {
    fontFamily: fonts.outfit.bold,
    fontSize: 28,
    color: colors.onSurface,
    textAlign: 'center',
  },
  details: {
    fontFamily: fonts.hanken.medium,
    fontSize: 14,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
});
