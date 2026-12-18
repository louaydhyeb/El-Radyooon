import type { NavigatorScreenParams } from '@react-navigation/native';

export type FavoritesStackParamList = {
  FavoritesHome: undefined;
  ListDetail: { listId: string };
};

export type TabParamList = {
  Accueil: undefined;
  Explorer: { query?: string; tag?: string; countrycode?: string } | undefined;
  Favoris: NavigatorScreenParams<FavoritesStackParamList> | undefined;
};

export type RootStackParamList = {
  Welcome: undefined;
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  Player: undefined;
  Window: undefined;
  Globe: undefined;
  Tuner: undefined;
  Board: undefined;
  Premium: undefined;
  Settings: undefined;
  Alarms: undefined;
  Songs: undefined;
};
