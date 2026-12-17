import {
  Canvas,
  Fill,
  FilterMode,
  ImageShader,
  MipmapMode,
  Shader,
} from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FlipInEasyX, useDerivedValue } from 'react-native-reanimated';
import { useT } from '../../i18n';
import type { BoardRow } from '../../services/songBoard';
import { stationPlaceName } from '../../services/stationPlace';
import { useSettingsStore } from '../../store/settingsStore';
import { songKey, useSongsStore } from '../../store/songsStore';
import { colors, fonts } from '../../theme/tokens';
import { localTime } from '../../utils/globe';
import { countryFlag } from '../../utils/station';
import { Icon } from '../Icon';
import { PressableScale } from '../PressableScale';
import { STRIP, toFlaps } from './alphabet';
import { flapShader, GLYPHS, MAX_ROWS } from './flapShader';
import { useFlaps, type FlapRow } from './useFlaps';

const FLAP_WIDTH = 16.5;
const FLAP_RATIO = 1.5;
const HEADER = 24;
const LINE_SPACE = 3;
const ROW_SPACE = 12;

/** How the board is cut into rows and flaps for a given space. */
export function boardLayout(width: number, height: number) {
  const columns = Math.max(1, Math.floor(width / FLAP_WIDTH));
  const cell = { width: width / columns, height: (width / columns) * FLAP_RATIO };
  const lineGap = cell.height + LINE_SPACE;
  const pitch = HEADER + lineGap + cell.height + ROW_SPACE;
  const count = Math.max(0, Math.min(MAX_ROWS, Math.floor((height + ROW_SPACE) / pitch)));
  return { columns, cell, lineGap, pitch, count };
}

type Props = {
  width: number;
  layout: ReturnType<typeof boardLayout>;
  rows: (BoardRow | null)[];
  now: Date;
  playing: string | null;
  onPlay: (row: BoardRow) => void;
  onTurn: () => void;
};

/** Songs on air, on split flaps. The letters are drawn; what can be read and touched lies above. */
export function SongBoard({ width, layout, rows, now, playing, onPlay, onTurn }: Props) {
  const { columns, cell, lineGap, pitch, count } = layout;
  const lines = useMemo<FlapRow[]>(
    () =>
      Array.from({ length: count }, (_, index) => {
        const row = rows[index];
        const flapsFor = (text: string) =>
          toFlaps(text, columns) ?? new Array<number>(columns).fill(STRIP);
        return {
          lines: [flapsFor(row?.song.artist ?? ''), flapsFor(row?.song.title ?? '')],
          lit: row != null && row.station.stationuuid === playing,
        };
      }),
    [columns, count, playing, rows],
  );
  const { glyphs, image, state } = useFlaps(lines, columns, onTurn);
  const height = count * pitch;

  const uniforms = useDerivedValue(() => ({
    cell: [cell.width, cell.height],
    columns,
    rows: count,
    pitch,
    offset: HEADER,
    lineGap,
    ...state.value,
  }));

  return (
    <View style={{ width, height }}>
      {glyphs ? (
        <Canvas style={[StyleSheet.absoluteFill, { width, height }]} opaque>
          <Fill>
            <Shader source={flapShader} uniforms={uniforms}>
              <ImageShader
                image={image}
                fit="none"
                rect={{ x: 0, y: 0, width: columns, height: count * 2 }}
                sampling={{ filter: FilterMode.Nearest, mipmap: MipmapMode.None }}
              />
              <ImageShader
                image={glyphs}
                fit="none"
                rect={{
                  x: 0,
                  y: 0,
                  width: GLYPHS.columns * GLYPHS.width,
                  height: GLYPHS.rows * GLYPHS.height,
                }}
                sampling={{ filter: FilterMode.Linear, mipmap: MipmapMode.None }}
              />
            </Shader>
          </Fill>
        </Canvas>
      ) : null}
      {lines.map((line, index) => {
        const row = rows[index];
        return row ? (
          <Row
            key={index}
            row={row}
            now={now}
            lit={line.lit}
            strips={[line.lines[0][0] === STRIP, line.lines[1][0] === STRIP]}
            top={index * pitch}
            layout={layout}
            onPlay={onPlay}
          />
        ) : null;
      })}
    </View>
  );
}

type RowProps = {
  row: BoardRow;
  now: Date;
  lit: boolean;
  /** Lines that flaps can't write, shown as a text. */
  strips: [boolean, boolean];
  top: number;
  layout: Props['layout'];
  onPlay: (row: BoardRow) => void;
};

function Row({ row, now, lit, strips, top, layout, onPlay }: RowProps) {
  const t = useT();
  const locale = useSettingsStore((s) => s.locale);
  const { station, song, place } = row;
  const saved = useSongsStore((s) => s.liked.some((item) => songKey(item) === songKey(song)));
  const toggleLiked = useSongsStore((s) => s.toggleLiked);
  const { cell, lineGap, pitch } = layout;
  const time = place ? localTime(place, now, locale) : null;
  const where = [
    time,
    place ? `${countryFlag(place.countrycode)} ${stationPlaceName(place, locale)}` : null,
    station.name,
  ]
    .filter(Boolean)
    .join('  ·  ');

  return (
    <View style={[styles.row, { top, height: pitch - ROW_SPACE }]}>
      <PressableScale
        onPress={() => onPlay(row)}
        scale={0.99}
        accessibilityRole="button"
        accessibilityState={{ selected: lit }}
        accessibilityLabel={`${song.title}, ${song.artist}, ${where}`}
        style={styles.touch}
      >
        <View style={[styles.header, lit && styles.headerLit]}>
          <Text style={[styles.where, lit && styles.whereLit]} numberOfLines={1}>
            {where}
          </Text>
        </View>
        {[song.artist, song.title].map((text, line) =>
          strips[line] ? (
            <Animated.View
              key={`${line}${text}`}
              entering={FlipInEasyX.delay(90 + line * 140).duration(400)}
              style={[styles.strip, { top: HEADER + line * lineGap, height: cell.height }]}
            >
              <Text
                style={[styles.stripText, { lineHeight: cell.height }, lit && styles.whereLit]}
                numberOfLines={1}
              >
                {text}
              </Text>
            </Animated.View>
          ) : null,
        )}
      </PressableScale>
      {lit ? (
        <PressableScale
          onPress={() =>
            toggleLiked({ ...song, stationUuid: station.stationuuid, stationName: station.name })
          }
          hitSlop={10}
          accessibilityRole="button"
          accessibilityState={{ selected: saved }}
          accessibilityLabel={t(saved ? 'songs.unsave' : 'songs.save')}
          style={styles.save}
        >
          <Icon
            name={saved ? 'bookmark' : 'bookmark-border'}
            size={20}
            color={colors.primaryFixed}
          />
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    start: 0,
    end: 0,
  },
  touch: {
    flex: 1,
  },
  header: {
    height: HEADER,
    justifyContent: 'center',
  },
  headerLit: {
    paddingEnd: 32,
  },
  where: {
    fontFamily: fonts.hanken.semibold,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    textAlign: 'left',
  },
  whereLit: {
    color: colors.primaryFixed,
  },
  strip: {
    position: 'absolute',
    start: 10,
    end: 10,
    justifyContent: 'center',
  },
  stripText: {
    fontFamily: fonts.outfit.semibold,
    fontSize: 16,
    color: colors.onSurface,
    textAlign: 'left',
    includeFontPadding: false,
  },
  save: {
    position: 'absolute',
    end: 0,
    top: 0,
    width: 28,
    height: HEADER,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
