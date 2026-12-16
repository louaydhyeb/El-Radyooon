import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { CompositeNavigationProp, RouteProp } from '@react-navigation/native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { FavoriteStationCard } from '../components/cards/FavoriteStationCard';
import { EmptyState, LoadingState } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { NameSheet } from '../components/NameSheet';
import { PressableScale } from '../components/PressableScale';
import { AddFavoritesSheet } from '../components/StationListSheets';
import { useT } from '../i18n';
import type {
  FavoritesStackParamList,
  RootStackParamList,
  TabParamList,
} from '../navigation/types';
import { listCountKey, useListsStore } from '../store/listsStore';
import { usePlayerStore } from '../store/playerStore';
import { colors, fonts, radii } from '../theme/tokens';

type Nav = CompositeNavigationProp<
  NativeStackNavigationProp<FavoritesStackParamList, 'ListDetail'>,
  CompositeNavigationProp<
    BottomTabNavigationProp<TabParamList>,
    NativeStackNavigationProp<RootStackParamList>
  >
>;

export function ListDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<FavoritesStackParamList, 'ListDetail'>>();
  const t = useT();
  const hydrated = useListsStore((s) => s.hydrated);
  const list = useListsStore((s) => s.lists.find((item) => item.id === route.params.listId));
  const renameList = useListsStore((s) => s.renameList);
  const deleteList = useListsStore((s) => s.deleteList);
  const removeStation = useListsStore((s) => s.removeStation);
  const current = usePlayerStore((s) => s.currentStation);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const playStation = usePlayerStore((s) => s.playStation);
  const [renameOpen, setRenameOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  if (!hydrated) {
    return (
      <View style={styles.screen}>
        <LoadingState />
      </View>
    );
  }

  if (!list) {
    return (
      <View style={styles.screen}>
        <View style={styles.header}>
          <PressableScale onPress={() => navigation.goBack()} style={styles.iconBtn}>
            <Icon name="arrow-back" size={20} color={colors.onSurface} />
          </PressableScale>
        </View>
        <EmptyState
          icon="playlist-remove"
          title={t('lists.missingTitle')}
          subtitle={t('lists.missingSubtitle')}
        />
      </View>
    );
  }

  const stations = list.stations;

  const confirmDelete = () => {
    Alert.alert(t('lists.deleteTitle'), t('lists.deleteBody'), [
      { text: t('settings.cancel'), style: 'cancel' },
      {
        text: t('lists.delete'),
        style: 'destructive',
        onPress: () => {
          deleteList(list.id);
          navigation.goBack();
        },
      },
    ]);
  };

  const openOptions = () => {
    Alert.alert(list.name, undefined, [
      { text: t('lists.rename'), onPress: () => setRenameOpen(true) },
      { text: t('lists.delete'), style: 'destructive', onPress: confirmDelete },
      { text: t('player.close'), style: 'cancel' },
    ]);
  };

  const playAll = () => {
    const first = stations[0];
    if (!first) {
      return;
    }
    void playStation(first, stations);
    navigation.navigate('Player');
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <PressableScale
          accessibilityLabel={t('player.close')}
          onPress={() => navigation.goBack()}
          style={styles.iconBtn}
        >
          <Icon name="arrow-back" size={20} color={colors.onSurface} />
        </PressableScale>
        <View style={styles.headerText}>
          <Text style={styles.title} numberOfLines={1}>
            {list.name}
          </Text>
          <Text style={styles.count}>
            {t(listCountKey(stations.length), { count: stations.length })}
          </Text>
        </View>
        <PressableScale
          accessibilityLabel={t('a11y.listOptions')}
          onPress={openOptions}
          style={styles.iconBtn}
        >
          <Icon name="more-vert" size={20} color={colors.onSurfaceVariant} />
        </PressableScale>
      </View>

      <View style={styles.actions}>
        <PressableScale
          accessibilityLabel={t('lists.addStations')}
          onPress={() => setAddOpen(true)}
          style={styles.action}
        >
          <Icon name="playlist-add" size={18} color={colors.primaryFixed} />
          <Text style={styles.actionText}>{t('lists.addStations')}</Text>
        </PressableScale>
        {stations.length > 0 ? (
          <PressableScale
            accessibilityLabel={t('lists.playAll')}
            onPress={playAll}
            style={styles.playAll}
          >
            <Icon name="play-arrow" size={18} color={colors.onPrimaryFixed} />
            <Text style={styles.playAllText}>{t('lists.playAll')}</Text>
          </PressableScale>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        {stations.length === 0 ? (
          <EmptyState
            icon="queue-music"
            title={t('lists.emptyStationsTitle')}
            subtitle={t('lists.emptyStationsSubtitle')}
          />
        ) : (
          stations.map((station) => (
            <FavoriteStationCard
              key={station.stationuuid}
              station={station}
              isPlaying={isPlaying && current?.stationuuid === station.stationuuid}
              removeIcon="playlist-remove"
              removeLabel={t('lists.removeStation')}
              onOpen={() => {
                void playStation(station, stations);
                navigation.navigate('Player');
              }}
              onRemove={() => removeStation(list.id, station.stationuuid)}
            />
          ))
        )}
      </ScrollView>

      {renameOpen ? (
        <NameSheet
          visible
          title={t('lists.renameTitle')}
          placeholder={t('lists.namePlaceholder')}
          confirmLabel={t('lists.save')}
          cancelLabel={t('settings.cancel')}
          initialValue={list.name}
          onSubmit={(name) => renameList(list.id, name)}
          onClose={() => setRenameOpen(false)}
        />
      ) : null}
      {addOpen ? (
        <AddFavoritesSheet visible listId={list.id} onClose={() => setAddOpen(false)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLowest,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.white05,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fonts.outfit.bold,
    fontSize: 22,
    color: colors.onSurface,
    textAlign: 'left',
  },
  count: {
    fontFamily: fonts.hanken.regular,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    textAlign: 'left',
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  actionText: {
    fontFamily: fonts.hanken.semibold,
    fontSize: 13,
    color: colors.onSurface,
  },
  playAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryFixed,
  },
  playAllText: {
    fontFamily: fonts.hanken.bold,
    fontSize: 13,
    color: colors.onPrimaryFixed,
  },
  list: {
    paddingHorizontal: 20,
    paddingBottom: 160,
    gap: 10,
  },
});
