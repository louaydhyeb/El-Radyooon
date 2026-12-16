import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { radioBrowserApi } from '../api/radioBrowserApi';
import { useT } from '../i18n';
import { usePlayerStore } from '../store/playerStore';
import { colors, fonts, radii } from '../theme/tokens';
import type { RadioStation } from '../types/radio';
import { HorizontalStationCard } from './cards/HorizontalStationCard';
import { EmptyState, ErrorState, LoadingState } from './Feedback';
import { Icon } from './Icon';
import { PressableScale } from './PressableScale';

type Props = {
  station: RadioStation;
  onClose: () => void;
};

export function SimilarStationsSheet({ station, onClose }: Props) {
  const t = useT();
  const playStation = usePlayerStore((s) => s.playStation);
  // Auto-skip can change the current station while the sheet is open; keep the original.
  const [source] = useState(station);
  const [stations, setStations] = useState<RadioStation[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(
    () =>
      radioBrowserApi
        .getSimilarStations(source)
        .then(setStations)
        .catch(() => setFailed(true)),
    [source],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const play = (next: RadioStation) => {
    void playStation(next, stations ?? [next]);
    onClose();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.heading}>
              <Text style={styles.title}>{t('player.similar')}</Text>
              <Text style={styles.sub} numberOfLines={1}>
                {source.name}
              </Text>
            </View>
            <PressableScale
              accessibilityLabel={t('player.close')}
              onPress={onClose}
              style={styles.close}
            >
              <Icon name="close" size={18} color={colors.onSurfaceVariant} />
            </PressableScale>
          </View>
          {failed ? (
            <ErrorState
              message={t('home.loadError')}
              onRetry={() => {
                setFailed(false);
                void load();
              }}
            />
          ) : !stations ? (
            <LoadingState />
          ) : stations.length === 0 ? (
            <EmptyState title={t('player.similarEmpty')} />
          ) : (
            <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
              {stations.map((item) => (
                <HorizontalStationCard
                  key={item.stationuuid}
                  station={item}
                  onPlay={() => play(item)}
                  onOpen={() => play(item)}
                />
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  sheet: {
    backgroundColor: colors.surfaceContainerLowest,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    paddingHorizontal: 20,
    paddingBottom: 32,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.white20,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  heading: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fonts.outfit.bold,
    fontSize: 18,
    color: colors.onSurface,
    textAlign: 'left',
  },
  sub: {
    fontFamily: fonts.hanken.regular,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 2,
    textAlign: 'left',
  },
  close: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    maxHeight: 460,
  },
  list: {
    gap: 10,
    paddingBottom: 12,
  },
});
