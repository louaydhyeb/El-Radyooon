import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  BackHandler,
  I18nManager,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  FadeInLeft,
  FadeInRight,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlobeCanvas, globeRadius } from '../components/globe/GlobeCanvas';
import { useGlobeGesture, useGlobeView } from '../components/globe/useGlobeControls';
import { PressableScale } from '../components/PressableScale';
import { AlarmSample, SongsSample } from '../components/WelcomeSamples';
import { useT } from '../i18n';
import type { TranslationKey } from '../i18n/translations';
import type { RootStackParamList } from '../navigation/types';
import { globeStart } from '../services/globeStations';
import { enterFeature } from '../store/premiumStore';
import { useSettingsStore } from '../store/settingsStore';
import { colors, fonts, radii, shadows, typography } from '../theme/tokens';
import { sunPosition } from '../utils/globe';

type Page = {
  id: 'globe' | 'songs' | 'alarm' | 'start';
  title: TranslationKey;
  body: TranslationKey;
};

const PAGES: Page[] = [
  { id: 'globe', title: 'welcome.globeTitle', body: 'welcome.globeBody' },
  { id: 'songs', title: 'welcome.songsTitle', body: 'welcome.songsBody' },
  { id: 'alarm', title: 'welcome.alarmTitle', body: 'welcome.alarmBody' },
  { id: 'start', title: 'welcome.startTitle', body: 'welcome.startBody' },
];
const LAST = PAGES.length - 1;

const TURN_MS = 80_000;
const FADE_MS = 350;
const SLIDE_MS = 300;
const SWIPE_DISTANCE = 48;
/** Share of the stage's height the globe may fill, leaving room for its glow. */
const GLOBE_FILL = 0.44;
const MAX_FONT_SCALE = 1.4;
/** Below this a sample is unreadable, so the text gets the room instead. */
const MIN_SAMPLE_SCALE = 0.6;

const ignoreMove = () => undefined;

function useAppActive() {
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setActive(state === 'active'),
    );
    return () => subscription.remove();
  }, []);
  return active;
}

/** Shown once after the first launch, and again from Settings. */
export function WelcomeScreen() {
  const t = useT();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const focused = useIsFocused();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();

  const [{ index, forward }, setPage] = useState({ index: 0, forward: true });
  const [start] = useState(globeStart);
  const [sun] = useState(() => sunPosition(new Date()));
  const [stage, setStage] = useState<{ y: number; height: number } | null>(null);
  const [sampleHeight, setSampleHeight] = useState(0);
  /** The globe is under a finger, or still coasting after it. */
  const [held, setHeld] = useState(false);

  const page = PAGES[index];
  const showsGlobe = page.id === 'globe' || page.id === 'start';

  const turnPage = useCallback((step: 1 | -1) => {
    setHeld(false);
    setPage((current) => {
      const next = Math.min(LAST, Math.max(0, current.index + step));
      return next === current.index ? current : { index: next, forward: step === 1 };
    });
  }, []);

  const announced = useRef(0);
  useEffect(() => {
    if (announced.current !== index) {
      announced.current = index;
      AccessibilityInfo.announceForAccessibility(
        `${t('welcome.step', { page: index + 1, count: PAGES.length })}. ${t(PAGES[index].title)}`,
      );
    }
  }, [index, t]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (index === 0) {
          return false;
        }
        turnPage(-1);
        return true;
      });
      return () => subscription.remove();
    }, [index, turnPage]),
  );

  const finish = (openGlobe: boolean) => {
    useSettingsStore.getState().markWelcomeSeen();
    // Once its free openings are used, the globe gives way to the screen that sells it.
    const globe = openGlobe
      ? enterFeature('Globe')
        ? ({ name: 'Globe' } as const)
        : ({ name: 'Premium', params: { feature: 'Globe' } } as const)
      : null;
    if (navigation.canGoBack()) {
      // Opened from Settings.
      if (globe?.name === 'Globe') {
        navigation.replace('Globe');
      } else if (globe) {
        navigation.replace('Premium', globe.params);
      } else {
        navigation.goBack();
      }
      return;
    }
    navigation.reset(
      globe
        ? { index: 1, routes: [{ name: 'Tabs' }, globe] }
        : { index: 0, routes: [{ name: 'Tabs' }] },
    );
  };

  // The canvas reaches the bottom of the screen and is placed so its centre, where the globe is
  // drawn, falls in the middle of the stage.
  const centre = stage ? stage.y + stage.height / 2 : height / 2;
  const canvasHeight = 2 * (height - centre);
  const { view } = useGlobeView(start);
  const { lng, zoom } = view;
  const pulse = useSharedValue(0);
  const globeOpacity = useSharedValue(1);

  useEffect(() => {
    if (stage) {
      zoom.set(Math.min(1, (stage.height * GLOBE_FILL) / globeRadius(width, canvasHeight, 1)));
    }
  }, [canvasHeight, stage, width, zoom]);

  useEffect(() => {
    globeOpacity.set(withTiming(showsGlobe ? 1 : 0, { duration: FADE_MS }));
  }, [globeOpacity, showsGlobe]);

  const turning = showsGlobe && focused && appActive && !held && !reducedMotion;
  useEffect(() => {
    if (!turning) {
      return;
    }
    lng.set(
      withRepeat(
        withTiming(lng.get() + 360, { duration: TURN_MS, easing: Easing.linear }),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(lng);
  }, [lng, turning]);

  const onGrab = useCallback(() => setHeld(true), []);
  const onRest = useCallback(() => setHeld(false), []);
  const globeGesture = useGlobeGesture({
    view,
    width,
    height: canvasHeight,
    zoomable: false,
    onGrab,
    onMove: ignoreMove,
    onRest,
  });

  // The globe's own gesture starts sooner, so turning the globe never turns the page.
  const swipe = useMemo(() => {
    const towardsNext = I18nManager.isRTL ? 1 : -1;
    return Gesture.Pan()
      .activeOffsetX([-16, 16])
      .failOffsetY([-24, 24])
      .onEnd((event) => {
        if (Math.abs(event.translationX) > SWIPE_DISTANCE) {
          scheduleOnRN(turnPage, event.translationX * towardsNext > 0 ? 1 : -1);
        }
      });
  }, [turnPage]);

  const onStageLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) =>
    setStage({ y: layout.y, height: layout.height });

  // Large text on a short screen leaves little room for the sample.
  const sampleScale = stage && sampleHeight ? Math.min(1, stage.height / sampleHeight) : 1;

  const globeStyle = useAnimatedStyle(() => ({ opacity: globeOpacity.get() }));
  const fromRight = forward !== I18nManager.isRTL;
  const entering = (fromRight ? FadeInRight : FadeInLeft).duration(SLIDE_MS);

  return (
    <GestureDetector gesture={swipe}>
      <View
        collapsable={false}
        style={[
          styles.screen,
          { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 12) + 12 },
        ]}
      >
        {stage ? (
          <Animated.View
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={[styles.globe, { top: height - canvasHeight }, globeStyle]}
          >
            <GlobeCanvas
              view={view}
              width={width}
              height={canvasHeight}
              sun={sun}
              target={null}
              pulse={pulse}
            />
          </Animated.View>
        ) : null}

        <View style={styles.top}>
          {index < LAST ? (
            <PressableScale
              onPress={() => finish(false)}
              accessibilityRole="button"
              style={styles.skip}
            >
              <Text style={styles.skipText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {t('welcome.skip')}
              </Text>
            </PressableScale>
          ) : null}
        </View>

        <View style={styles.stage} onLayout={onStageLayout}>
          {showsGlobe ? (
            <GestureDetector gesture={globeGesture}>
              <View collapsable={false} style={StyleSheet.absoluteFill} />
            </GestureDetector>
          ) : (
            <Animated.View
              key={page.id}
              entering={entering}
              pointerEvents="none"
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
            >
              <View
                onLayout={({ nativeEvent }) => setSampleHeight(nativeEvent.layout.height)}
                style={{
                  opacity: sampleScale < MIN_SAMPLE_SCALE ? 0 : 1,
                  transform: [{ scale: sampleScale }],
                }}
              >
                {page.id === 'songs' ? <SongsSample /> : <AlarmSample />}
              </View>
            </Animated.View>
          )}
        </View>

        <Animated.View key={index} entering={entering} style={styles.text}>
          <Text
            accessibilityRole="header"
            style={styles.title}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
          >
            {t(page.title)}
          </Text>
          <Text style={styles.body} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {t(page.body)}
          </Text>
        </Animated.View>

        <View
          accessible
          accessibilityLabel={t('welcome.step', { page: index + 1, count: PAGES.length })}
          style={styles.dots}
        >
          {PAGES.map((item, at) => (
            <View key={item.id} style={[styles.dot, at === index && styles.dotActive]} />
          ))}
        </View>

        {index < LAST ? (
          <PressableScale
            scale={0.98}
            onPress={() => turnPage(1)}
            accessibilityRole="button"
            style={[styles.button, styles.primary]}
          >
            <Text style={styles.primaryText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {t('welcome.next')}
            </Text>
          </PressableScale>
        ) : (
          <View style={styles.choices}>
            <PressableScale
              scale={0.98}
              onPress={() => finish(true)}
              accessibilityRole="button"
              style={[styles.button, styles.primary]}
            >
              <Text style={styles.primaryText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {t('welcome.openGlobe')}
              </Text>
            </PressableScale>
            <PressableScale
              scale={0.98}
              onPress={() => finish(false)}
              accessibilityRole="button"
              style={[styles.button, styles.secondary]}
            >
              <Text style={styles.secondaryText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {t('welcome.goHome')}
              </Text>
            </PressableScale>
          </View>
        )}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    overflow: 'hidden',
    paddingHorizontal: 24,
    backgroundColor: colors.surfaceContainerLowest,
  },
  globe: {
    position: 'absolute',
    left: 0,
  },
  top: {
    minHeight: 44,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  skip: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  skipText: {
    ...typography.labelLg,
    color: colors.onSurfaceVariant,
  },
  stage: {
    flex: 1,
    minHeight: 0,
    justifyContent: 'center',
  },
  text: {
    gap: 10,
    paddingTop: 12,
  },
  title: {
    fontFamily: fonts.outfit.bold,
    fontSize: 28,
    lineHeight: 36,
    color: colors.onSurface,
    textAlign: 'center',
  },
  body: {
    ...typography.bodyLg,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 24,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.white20,
  },
  dotActive: {
    width: 24,
    backgroundColor: colors.primaryFixed,
  },
  choices: {
    gap: 10,
  },
  button: {
    minHeight: 52,
    borderRadius: radii.pill,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    backgroundColor: colors.primaryFixed,
    ...shadows.limeSoft,
  },
  primaryText: {
    fontFamily: fonts.outfit.bold,
    fontSize: 16,
    color: colors.onPrimaryFixed,
  },
  secondary: {
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.cardBorderStrong,
  },
  secondaryText: {
    fontFamily: fonts.outfit.semibold,
    fontSize: 16,
    color: colors.onSurface,
  },
});
