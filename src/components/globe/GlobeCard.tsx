import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useT } from '../../i18n';
import { formatNowPlaying } from '../../services/icy';
import { useFavoritesStore } from '../../store/favoritesStore';
import { usePlayerStore } from '../../store/playerStore';
import { colors, fonts, radii } from '../../theme/tokens';
import { formatBitrateCodec } from '../../utils/station';
import { Icon } from '../Icon';
import { PressableScale } from '../PressableScale';
import { StationArtwork } from '../StationArtwork';

type Props = {
  onOpenPlayer: () => void;
  /** Absent when this place has only one station. */
  onNextHere?: () => void;
};

/** The station playing on the globe, with its controls. */
export function GlobeCard({ onOpenPlayer, onNextHere }: Props) {
  const t = useT();
  const station = usePlayerStore((s) => s.currentStation);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const error = usePlayerStore((s) => s.error);
  const nowPlaying = usePlayerStore((s) => s.nowPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const isFavorite = useFavoritesStore((s) =>
    station ? s.isFavorite(station.stationuuid) : false,
  );
  const toggleFavorite = useFavoritesStore((s) => s.toggleFavorite);

  if (!station) {
    return null;
  }
  const status = error
    ? t('errors.unavailable')
    : isBuffering
      ? t('mini.connecting')
      : (formatNowPlaying(nowPlaying) ?? t('mini.live', { info: formatBitrateCodec(station) }));

  return (
    <View style={styles.card}>
      <PressableScale
        onPress={onOpenPlayer}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel={`${station.name}, ${t('globe.openPlayer')}`}
        style={styles.station}
      >
        <StationArtwork station={station} size={44} rounded={12} />
        <View style={styles.text}>
          <Text style={styles.name} numberOfLines={1}>
            {station.name}
          </Text>
          <Text style={styles.status} numberOfLines={1}>
            {status}
          </Text>
        </View>
      </PressableScale>
      <PressableScale
        onPress={() => toggleFavorite(station)}
        accessibilityRole="button"
        accessibilityState={{ selected: isFavorite }}
        accessibilityLabel={t('globe.favorite')}
        style={styles.action}
      >
        <Icon
          name={isFavorite ? 'favorite' : 'favorite-border'}
          size={22}
          color={isFavorite ? colors.primaryFixed : colors.onSurfaceVariant}
        />
      </PressableScale>
      {onNextHere ? (
        <PressableScale
          onPress={onNextHere}
          accessibilityRole="button"
          accessibilityLabel={t('globe.nextHere')}
          style={styles.action}
        >
          <Icon name="skip-next" size={24} color={colors.onSurface} />
        </PressableScale>
      ) : null}
      <PressableScale
        onPress={() => void togglePlay()}
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? t('player.pause') : t('player.listen')}
        style={styles.play}
      >
        {isBuffering ? (
          <ActivityIndicator size="small" color={colors.onPrimaryFixed} />
        ) : (
          <Icon name={isPlaying ? 'pause' : 'play-arrow'} size={24} color={colors.onPrimaryFixed} />
        )}
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 4,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.cardBorderStrong,
    backgroundColor: 'rgba(27,27,31,0.92)',
  },
  station: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  text: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    fontFamily: fonts.outfit.bold,
    fontSize: 15,
    color: colors.onSurface,
    textAlign: 'left',
  },
  status: {
    fontFamily: fonts.hanken.regular,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    textAlign: 'left',
  },
  action: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  play: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
