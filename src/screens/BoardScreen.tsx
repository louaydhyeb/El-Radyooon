import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BandChips } from '../components/BandChips';
import { boardLayout, SongBoard } from '../components/board/SongBoard';
import { useSongBoard } from '../components/board/useSongBoard';
import { GlobeCard } from '../components/globe/GlobeCard';
import { Icon } from '../components/Icon';
import { PressableScale } from '../components/PressableScale';
import { useT } from '../i18n';
import type { RootStackParamList } from '../navigation/types';
import { audioService } from '../services/audioService';
import { boardBands, type BoardBand } from '../services/songBoard';
import { usePlayerStore } from '../store/playerStore';
import { useSettingsStore } from '../store/settingsStore';
import { colors, fonts } from '../theme/tokens';

const BUTTON_SIZE = 44;
const MARGIN = 16;
const CLOCK_MS = 10_000;
/** Kept free for the player's card, so the board doesn't lose a line when a radio starts. */
const CARD_HEIGHT = 74;

export function BoardScreen() {
  const t = useT();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const focused = useIsFocused();
  const soundOn = useSettingsStore((s) => s.boardSound);
  const setSoundOn = useSettingsStore((s) => s.setBoardSound);
  const playing = usePlayerStore((s) => s.currentStation?.stationuuid ?? null);

  const [bands] = useState(boardBands);
  const [band, setBand] = useState<BoardBand>(bands[0]);
  const [height, setHeight] = useState(0);
  const boardWidth = width - 2 * MARGIN;
  const layout = useMemo(() => boardLayout(boardWidth, height), [boardWidth, height]);
  const { rows, status, clear, play } = useSongBoard(band, layout.count, focused);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);

  // The letters are only heard when nothing else is.
  const onTurn = useCallback(() => {
    const { isPlaying, isBuffering } = usePlayerStore.getState();
    if (soundOn && focused && !isPlaying && !isBuffering) {
      audioService.playFlaps();
    }
  }, [focused, soundOn]);
  useEffect(() => () => audioService.releaseFlaps(), []);

  const hint =
    status === 'offline'
      ? t('globe.offline')
      : status === 'empty'
        ? t('board.empty')
        : status === 'searching'
          ? t('board.searching')
          : t('board.howTo');

  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 12) + 12 },
      ]}
    >
      <View style={styles.top}>
        <PressableScale
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t('player.close')}
          style={styles.button}
        >
          <Icon name="close" size={22} color={colors.onSurface} />
        </PressableScale>
        <Text style={styles.title} accessibilityRole="header">
          {t('board.title')}
        </Text>
        <PressableScale
          onPress={() => setSoundOn(!soundOn)}
          accessibilityRole="button"
          accessibilityLabel={soundOn ? t('board.soundOff') : t('board.soundOn')}
          style={styles.button}
        >
          <Icon
            name={soundOn ? 'volume-up' : 'volume-off'}
            size={22}
            color={soundOn ? colors.primaryFixed : colors.onSurfaceVariant}
          />
        </PressableScale>
      </View>

      <BandChips
        bands={bands}
        selected={band}
        onSelect={(next) => {
          if (next !== band) {
            clear();
            setBand(next);
          }
        }}
      />

      <View style={styles.board} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
        {layout.count > 0 ? (
          <SongBoard
            width={boardWidth}
            layout={layout}
            rows={rows}
            now={now}
            playing={playing}
            onPlay={play}
            onTurn={onTurn}
          />
        ) : null}
      </View>

      <View style={styles.card}>
        {playing && (status === 'ready' || status === 'searching') ? (
          <GlobeCard onOpenPlayer={() => navigation.navigate('Player')} />
        ) : (
          <Text style={styles.hint}>{hint}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLowest,
    gap: 14,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  title: {
    fontFamily: fonts.outfit.semibold,
    fontSize: 18,
    color: colors.onSurface,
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
  board: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: MARGIN,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  card: {
    minHeight: CARD_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: MARGIN,
  },
  hint: {
    fontFamily: fonts.hanken.medium,
    fontSize: 14,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
});
