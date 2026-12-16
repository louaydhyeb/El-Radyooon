import { useMemo, useState } from 'react';
import { FlatList, Linking, Share, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState } from '../components/Feedback';
import { FilterSheet } from '../components/FilterSheet';
import { Icon } from '../components/Icon';
import { PressableScale } from '../components/PressableScale';
import { useT } from '../i18n';
import { useSettingsStore } from '../store/settingsStore';
import { songKey, useSongsStore, type Song } from '../store/songsStore';
import { colors, fonts, radii } from '../theme/tokens';
import { afterSheetCloses } from '../utils/sheet';
import { songArtist, songLabel, spotifySearchUrl, youtubeSearchUrl } from '../utils/song';

type SongsTab = 'history' | 'liked';

const TABS: SongsTab[] = ['history', 'liked'];

export function SongsScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const t = useT();
  const locale = useSettingsStore((s) => s.locale);
  const history = useSongsStore((s) => s.history);
  const liked = useSongsStore((s) => s.liked);
  const toggleLiked = useSongsStore((s) => s.toggleLiked);
  const removeFromHistory = useSongsStore((s) => s.removeFromHistory);
  const [tab, setTab] = useState<SongsTab>('history');
  const [target, setTarget] = useState<Song | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const likedKeys = useMemo(() => new Set(liked.map(songKey)), [liked]);
  const songs = tab === 'history' ? history : liked;

  const formatHeardAt = (heardAt: number) =>
    new Date(heardAt).toLocaleString(locale, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });

  const onAction = (id: string) => {
    if (!target) {
      return;
    }
    if (id === 'spotify') {
      void Linking.openURL(spotifySearchUrl(target));
    } else if (id === 'youtube') {
      void Linking.openURL(youtubeSearchUrl(target));
    } else if (id === 'share') {
      afterSheetCloses(() => void Share.share({ message: songLabel(target) }));
    } else if (tab === 'history') {
      removeFromHistory(target.id);
    } else {
      toggleLiked(target);
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <PressableScale onPress={() => navigation.goBack()} style={styles.back}>
          <Icon name="arrow-back" size={20} color={colors.onSurface} />
        </PressableScale>
        <Text style={styles.headerTitle}>{t('songs.title')}</Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={styles.tabs}>
        {TABS.map((item) => {
          const active = item === tab;
          return (
            <PressableScale
              key={item}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setTab(item)}
              style={[styles.tab, active && styles.tabActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {t(item === 'history' ? 'songs.history' : 'songs.liked')}
              </Text>
            </PressableScale>
          );
        })}
      </View>

      <FlatList
        data={songs}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
        ListEmptyComponent={
          <EmptyState
            icon={tab === 'history' ? 'music-note' : 'bookmark-border'}
            title={t(tab === 'history' ? 'songs.historyEmptyTitle' : 'songs.likedEmptyTitle')}
            subtitle={t(
              tab === 'history' ? 'songs.historyEmptySubtitle' : 'songs.likedEmptySubtitle',
            )}
          />
        }
        renderItem={({ item }) => {
          const saved = likedKeys.has(songKey(item));
          const artist = songArtist(item);
          return (
            <PressableScale
              scale={0.98}
              onPress={() => {
                setTarget(item);
                setMenuOpen(true);
              }}
              style={styles.row}
            >
              <View style={styles.rowText}>
                <Text style={styles.songTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                {artist ? (
                  <Text style={styles.songArtist} numberOfLines={1}>
                    {artist}
                  </Text>
                ) : null}
                <Text style={styles.songMeta} numberOfLines={1}>
                  {item.stationName} • {formatHeardAt(item.heardAt)}
                </Text>
              </View>
              <PressableScale
                accessibilityLabel={t(saved ? 'songs.unsave' : 'songs.save')}
                onPress={() => toggleLiked(item)}
                style={styles.save}
              >
                <Icon
                  name={saved ? 'bookmark' : 'bookmark-border'}
                  size={22}
                  color={saved ? colors.primaryFixed : colors.onSurfaceVariant}
                />
              </PressableScale>
            </PressableScale>
          );
        }}
      />

      <FilterSheet
        visible={menuOpen}
        title={target ? songLabel(target) : ''}
        options={[
          { id: 'spotify', label: t('songs.spotify') },
          { id: 'youtube', label: t('songs.youtube') },
          { id: 'share', label: t('player.share') },
          { id: 'remove', label: t('songs.remove') },
        ]}
        onSelect={onAction}
        onClose={() => setMenuOpen(false)}
      />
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
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  headerSpacer: {
    width: 36,
  },
  back: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.white05,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: fonts.outfit.bold,
    fontSize: 18,
    color: colors.onSurface,
    textAlign: 'left',
  },
  tabs: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  tab: {
    flex: 1,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: {
    backgroundColor: colors.primaryFixed,
    borderColor: colors.primaryFixed,
  },
  tabText: {
    fontFamily: fonts.hanken.bold,
    fontSize: 14,
    color: colors.onSurfaceVariant,
  },
  tabTextActive: {
    color: colors.onPrimaryFixed,
  },
  list: {
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radii.xl,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  songTitle: {
    fontFamily: fonts.outfit.semibold,
    fontSize: 16,
    color: colors.onSurface,
    textAlign: 'left',
  },
  songArtist: {
    fontFamily: fonts.hanken.medium,
    fontSize: 13,
    color: colors.onSurface,
    marginTop: 2,
    textAlign: 'left',
  },
  songMeta: {
    fontFamily: fonts.hanken.regular,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 4,
    textAlign: 'left',
  },
  save: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
