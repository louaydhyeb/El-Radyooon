import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { Icon } from '../components/Icon';
import { PressableScale } from '../components/PressableScale';
import { useCityLights } from '../components/window/useCityLights';
import { useStationPlace } from '../components/window/useStationPlace';
import { WindowCanvas } from '../components/window/WindowCanvas';
import { useT } from '../i18n';
import { formatNowPlaying } from '../services/icy';
import { stationPlaceName } from '../services/stationPlace';
import { usePlayerStore } from '../store/playerStore';
import { useSettingsStore } from '../store/settingsStore';
import { colors, fonts } from '../theme/tokens';
import { localTime } from '../utils/globe';
import { skyAt, UNKNOWN_SKY } from '../utils/sky';
import { countryFlag } from '../utils/station';

const CLOCK_MS = 10_000;
const CONTROLS_MS = 5000;
const FADE_MS = 500;
/** Left alone this long, the picture dims. */
const DIM_AFTER_MS = 180_000;
const DIM_FADE_MS = 4000;
const DIMMED = 0.5;
const KEEP_AWAKE_TAG = 'window';
const SWIPE_DISTANCE = 60;
const SWIPE_SPEED = 500;
const BUTTON_SIZE = 48;

/** A number from 0 to 1, always the same for a given name. */
function numberFor(name: string): number {
  let hash = 2166136261;
  for (let at = 0; at < name.length; at += 1) {
    hash = Math.imul(hash ^ name.charCodeAt(at), 16777619) >>> 0;
  }
  return hash / 4294967296;
}

export function WindowScreen() {
  const t = useT();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const focused = useIsFocused();
  const locale = useSettingsStore((s) => s.locale);
  const station = usePlayerStore((s) => s.currentStation);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const error = usePlayerStore((s) => s.error);
  const nowPlaying = usePlayerStore((s) => s.nowPlaying);
  const canSkip = usePlayerStore((s) => s.queue.length > 1);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const playNext = usePlayerStore((s) => s.playNext);
  const playPrevious = usePlayerStore((s) => s.playPrevious);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);

  const place = useStationPlace(station);
  const sky = useMemo(() => (place ? skyAt(place, now) : UNKNOWN_SKY), [now, place]);
  const placeLabel = place ? stationPlaceName(place, locale) : t('window.somewhere');
  const time = place ? localTime(place, now, locale) : null;
  // The name in one language only, so that a place keeps its city when the language changes.
  const city = numberFor(place?.city?.names?.[0] ?? place?.countrycode ?? '');
  const lights = useCityLights(focused, isPlaying);

  const awake = focused && (isPlaying || isBuffering);
  useEffect(() => {
    if (!awake) {
      return;
    }
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [awake]);

  // The buttons leave after a while, except for someone who finds them with a screen reader.
  const [controlsShown, setControlsShown] = useState(true);
  const [screenReader, setScreenReader] = useState(false);
  const [touches, setTouches] = useState(0);
  const controls = useSharedValue(1);
  const dim = useSharedValue(0);
  const showControls = useCallback(() => {
    setControlsShown(true);
    setTouches((count) => count + 1);
  }, []);
  useEffect(() => {
    dim.set(withTiming(0, { duration: FADE_MS }));
    const hide = setTimeout(() => setControlsShown(false), CONTROLS_MS);
    const darken = setTimeout(
      () => dim.set(withTiming(DIMMED, { duration: DIM_FADE_MS })),
      DIM_AFTER_MS,
    );
    return () => {
      clearTimeout(hide);
      clearTimeout(darken);
    };
  }, [dim, touches]);
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled()
      .then(setScreenReader)
      .catch(() => {});
    const listener = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    return () => listener.remove();
  }, []);
  // Someone must also be able to see why nothing is heard, and to start again.
  const controlsVisible = controlsShown || screenReader || !isPlaying;
  useEffect(() => {
    controls.set(withTiming(controlsVisible ? 1 : 0, { duration: FADE_MS }));
  }, [controls, controlsVisible]);
  const controlsStyle = useAnimatedStyle(() => ({ opacity: controls.get() }));
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.get() }));

  const change = useCallback(
    (delta: 1 | -1) => {
      showControls();
      void (delta > 0 ? playNext() : playPrevious());
    },
    [playNext, playPrevious, showControls],
  );
  const onSwipe = useCallback(
    (delta: 1 | -1) => {
      void Haptics.selectionAsync();
      change(delta);
    },
    [change],
  );

  // Swiping left brings the next radio, whose button is on the right in every language.
  const drag = useSharedValue(0);
  const gesture = useMemo(() => {
    const swipe = Gesture.Pan()
      .enabled(canSkip)
      .activeOffsetX([-16, 16])
      .failOffsetY([-24, 24])
      .onChange((event) => {
        drag.set(event.translationX);
      })
      .onEnd((event) => {
        const far = Math.abs(event.translationX) > SWIPE_DISTANCE;
        const fast = Math.abs(event.velocityX) > SWIPE_SPEED;
        if (far || fast) {
          const way = Math.sign(far ? event.translationX : event.velocityX);
          scheduleOnRN(onSwipe, way < 0 ? 1 : -1);
        }
      })
      .onFinalize(() => {
        drag.set(withTiming(0, { duration: 350 }));
      });
    const tap = Gesture.Tap().onEnd(() => {
      scheduleOnRN(showControls);
    });
    return Gesture.Exclusive(swipe, tap);
  }, [canSkip, drag, onSwipe, showControls]);
  const headingStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: drag.get() * 0.35 }],
    opacity: 1 - Math.min(0.7, Math.abs(drag.get()) / 260),
  }));

  const details = error
    ? t(error === 'playFailed' ? 'errors.playFailed' : 'errors.unavailable')
    : isBuffering
      ? t('player.connecting')
      : formatNowPlaying(nowPlaying);

  return (
    <View style={styles.screen}>
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill} collapsable={false}>
          <WindowCanvas
            width={width}
            height={height}
            sky={sky}
            city={city}
            lights={lights}
            veil={controls}
          />
          <Animated.View
            style={[styles.heading, { top: insets.top + 76 }, headingStyle]}
            accessible
            accessibilityRole="header"
          >
            <Text style={styles.place} numberOfLines={2}>
              {place ? `${countryFlag(place.countrycode)} ` : ''}
              {placeLabel}
            </Text>
            {time ? (
              <Text style={styles.time} numberOfLines={1} adjustsFontSizeToFit>
                {time}
              </Text>
            ) : null}
          </Animated.View>
        </View>
      </GestureDetector>

      <Animated.View
        pointerEvents={controlsVisible ? 'box-none' : 'none'}
        style={[StyleSheet.absoluteFill, controlsStyle]}
      >
        <PressableScale
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t('player.close')}
          style={[styles.button, styles.close, { top: insets.top + 12 }]}
        >
          <Icon name="close" size={22} color={colors.white} />
        </PressableScale>

        <View
          pointerEvents="box-none"
          style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 12) + 16 }]}
        >
          <View pointerEvents="none" style={styles.texts}>
            <Text style={styles.station} numberOfLines={1}>
              {station?.name ?? t('player.emptyTitle')}
            </Text>
            <Text style={styles.details} numberOfLines={1}>
              {details ?? ' '}
            </Text>
          </View>
          <View style={styles.buttons}>
            {canSkip ? (
              <PressableScale
                onPress={() => change(-1)}
                accessibilityRole="button"
                accessibilityLabel={t('tuner.previous')}
                style={styles.button}
              >
                <Icon name="skip-previous" size={24} color={colors.white} />
              </PressableScale>
            ) : null}
            <PressableScale
              onPress={() => {
                showControls();
                void togglePlay();
              }}
              accessibilityRole="button"
              accessibilityLabel={isPlaying ? t('a11y.pause') : t('a11y.play')}
              style={[styles.button, styles.play]}
            >
              <Icon
                name={isPlaying ? 'pause' : 'play-arrow'}
                size={32}
                color={colors.onPrimaryFixed}
              />
            </PressableScale>
            {canSkip ? (
              <PressableScale
                onPress={() => change(1)}
                accessibilityRole="button"
                accessibilityLabel={t('tuner.next')}
                style={styles.button}
              >
                <Icon name="skip-next" size={24} color={colors.white} />
              </PressableScale>
            ) : null}
          </View>
        </View>
      </Animated.View>

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim, dimStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLowest,
  },
  heading: {
    position: 'absolute',
    start: 24,
    end: 24,
    alignItems: 'center',
  },
  place: {
    fontFamily: fonts.outfit.semibold,
    fontSize: 22,
    color: colors.white,
    textAlign: 'center',
  },
  time: {
    fontFamily: fonts.outfit.bold,
    fontSize: 76,
    lineHeight: 88,
    letterSpacing: -2,
    color: colors.white,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  bottom: {
    position: 'absolute',
    start: 0,
    end: 0,
    bottom: 0,
    paddingHorizontal: 24,
    gap: 18,
  },
  texts: {
    alignItems: 'center',
    gap: 4,
  },
  station: {
    fontFamily: fonts.outfit.semibold,
    fontSize: 20,
    color: colors.white,
    textAlign: 'center',
  },
  details: {
    fontFamily: fonts.hanken.medium,
    fontSize: 14,
    color: colors.white70,
    textAlign: 'center',
  },
  // Like on every player, "next" is on the right in all languages.
  buttons: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2,
    backgroundColor: 'rgba(14,14,18,0.5)',
    borderWidth: 1,
    borderColor: colors.white10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  close: {
    position: 'absolute',
    start: 20,
  },
  play: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primaryFixed,
    borderWidth: 0,
  },
  dim: {
    backgroundColor: colors.black,
  },
});
