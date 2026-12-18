import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { useFonts } from 'expo-font';
import {
  HankenGrotesk_400Regular,
  HankenGrotesk_500Medium,
  HankenGrotesk_600SemiBold,
  HankenGrotesk_700Bold,
  HankenGrotesk_800ExtraBold,
} from '@expo-google-fonts/hanken-grotesk';
import {
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
  Outfit_700Bold,
  Outfit_800ExtraBold,
} from '@expo-google-fonts/outfit';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RootNavigator } from './src/navigation/RootNavigator';
import { startAlarmService } from './src/services/alarm';
import { startAppUpdates } from './src/services/appUpdate';
import { startHomeWidgetSync } from './src/services/homeWidget';
import { startPremium } from './src/services/premium';
import { useSettingsStore } from './src/store/settingsStore';
import { colors } from './src/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => undefined);
void SystemUI.setBackgroundColorAsync(colors.surfaceContainerLowest);

const SETTINGS_TIMEOUT_MS = 1500;

/**
 * Whether to open on the tutorial, or null while the saved settings are loading. If they can't be
 * read in time the app opens on Home: a storage problem must not hold up the launch.
 */
function useShowWelcome(): boolean | null {
  const [show, setShow] = useState<boolean | null>(() =>
    useSettingsStore.persist.hasHydrated() ? !useSettingsStore.getState().welcomeSeen : null,
  );

  useEffect(() => {
    // The first answer wins, so finishing the tutorial or a late load changes nothing.
    const decide = (value: boolean) => setShow((current) => current ?? value);
    const decideFromSettings = () => decide(!useSettingsStore.getState().welcomeSeen);
    const unsubscribe = useSettingsStore.persist.onFinishHydration(decideFromSettings);
    if (useSettingsStore.persist.hasHydrated()) {
      decideFromSettings();
    }
    const timer = setTimeout(() => decide(false), SETTINGS_TIMEOUT_MS);
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, []);

  return show;
}

export default function App() {
  const showWelcome = useShowWelcome();
  const [fontsLoaded] = useFonts({
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
    Outfit_700Bold,
    Outfit_800ExtraBold,
    HankenGrotesk_400Regular,
    HankenGrotesk_500Medium,
    HankenGrotesk_600SemiBold,
    HankenGrotesk_700Bold,
    HankenGrotesk_800ExtraBold,
  });

  const loaded = fontsLoaded && showWelcome != null;

  const onReady = useCallback(async () => {
    if (loaded) {
      await SplashScreen.hideAsync();
    }
  }, [loaded]);

  useEffect(() => {
    if (!loaded) {
      return;
    }
    const stopWidget = startHomeWidgetSync();
    const stopAlarm = startAlarmService();
    const stopUpdates = startAppUpdates();
    const stopPremium = startPremium();
    return () => {
      stopWidget();
      stopAlarm();
      stopUpdates();
      stopPremium();
    };
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.surfaceContainerLowest }}>
      <SafeAreaProvider>
        <View style={{ flex: 1 }} onLayout={() => void onReady()}>
          <StatusBar style="light" />
          <RootNavigator showWelcome={showWelcome} />
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
