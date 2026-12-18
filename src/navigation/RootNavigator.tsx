import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomNav } from '../components/BottomNav';
import { MiniPlayer } from '../components/MiniPlayer';
import { PremiumGate } from '../components/PremiumGate';
import { UpdateCard } from '../components/UpdateCard';
import { AlarmsScreen } from '../screens/AlarmsScreen';
import { BoardScreen } from '../screens/BoardScreen';
import { ExploreScreen } from '../screens/ExploreScreen';
import { FavoritesScreen } from '../screens/FavoritesScreen';
import { GlobeScreen } from '../screens/GlobeScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { ListDetailScreen } from '../screens/ListDetailScreen';
import { PaywallScreen } from '../screens/PaywallScreen';
import { PlayerScreen } from '../screens/PlayerScreen';
import { SongsScreen } from '../screens/SongsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { TunerScreen } from '../screens/TunerScreen';
import { WindowScreen } from '../screens/WindowScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import type { FavoritesStackParamList, RootStackParamList, TabParamList } from './types';
import { colors } from '../theme/tokens';
import { usePlayerStore } from '../store/playerStore';
import { useSettingsStore } from '../store/settingsStore';
import { layoutDirection } from '../i18n';
import { navigationRef } from './navigationRef';

const Tab = createBottomTabNavigator<TabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();
const FavoritesStack = createNativeStackNavigator<FavoritesStackParamList>();

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.surfaceContainerLowest,
    card: colors.surfaceContainerLowest,
    text: colors.onSurface,
    border: colors.surfaceContainer,
    primary: colors.primaryFixed,
  },
};

function FavoritesNavigator() {
  return (
    <FavoritesStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.surfaceContainerLowest },
      }}
    >
      <FavoritesStack.Screen name="FavoritesHome" component={FavoritesScreen} />
      <FavoritesStack.Screen name="ListDetail" component={ListDetailScreen} />
    </FavoritesStack.Navigator>
  );
}

function TabLayout() {
  const hasStation = usePlayerStore((s) => Boolean(s.currentStation));
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.flex}>
      <Tab.Navigator
        tabBar={(props) => <BottomNav {...props} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: {
            backgroundColor: colors.surfaceContainerLowest,
            paddingTop: insets.top,
          },
        }}
      >
        <Tab.Screen name="Accueil" component={HomeScreen} />
        <Tab.Screen name="Explorer" component={ExploreScreen} />
        <Tab.Screen name="Favoris" component={FavoritesNavigator} />
      </Tab.Navigator>
      {hasStation ? (
        <MiniPlayer
          onExpand={() => {
            if (navigationRef.isReady()) {
              navigationRef.navigate('Player');
            }
          }}
        />
      ) : null}
      <UpdateCard aboveMiniPlayer={hasStation} />
    </View>
  );
}

function GatedWindow() {
  return (
    <PremiumGate feature="window">
      <WindowScreen />
    </PremiumGate>
  );
}

function GatedGlobe() {
  return (
    <PremiumGate feature="globe">
      <GlobeScreen />
    </PremiumGate>
  );
}

function GatedTuner() {
  return (
    <PremiumGate feature="tuner">
      <TunerScreen />
    </PremiumGate>
  );
}

function GatedBoard() {
  return (
    <PremiumGate feature="board">
      <BoardScreen />
    </PremiumGate>
  );
}

type Props = {
  /** Open on the tutorial instead of Home. Only read when the app starts. */
  showWelcome: boolean;
};

export function RootNavigator({ showWelcome }: Props) {
  const locale = useSettingsStore((s) => s.locale);

  return (
    <NavigationContainer ref={navigationRef} theme={navTheme} direction={layoutDirection(locale)}>
      <Stack.Navigator
        initialRouteName={showWelcome ? 'Welcome' : 'Tabs'}
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.surfaceContainerLowest },
        }}
      >
        <Stack.Screen name="Tabs" component={TabLayout} />
        <Stack.Screen
          name="Welcome"
          component={WelcomeScreen}
          options={{ animation: 'fade', gestureEnabled: false }}
        />
        <Stack.Screen
          name="Player"
          component={PlayerScreen}
          options={{ animation: 'slide_from_bottom', presentation: 'fullScreenModal' }}
        />
        <Stack.Screen
          name="Window"
          component={GatedWindow}
          options={{ animation: 'fade', presentation: 'fullScreenModal', gestureEnabled: false }}
        />
        <Stack.Screen
          name="Globe"
          component={GatedGlobe}
          options={{ animation: 'fade', gestureEnabled: false }}
        />
        <Stack.Screen
          name="Tuner"
          component={GatedTuner}
          options={{ animation: 'fade', gestureEnabled: false }}
        />
        <Stack.Screen
          name="Board"
          component={GatedBoard}
          options={{ animation: 'fade', gestureEnabled: false }}
        />
        <Stack.Screen name="Premium" component={PaywallScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="Alarms" component={AlarmsScreen} />
        <Stack.Screen name="Songs" component={SongsScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.surfaceContainerLowest },
});
