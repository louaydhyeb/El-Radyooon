import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { NetworkStateType, useNetworkState } from 'expo-network';
import { loadPool, readSong, type BoardBand, type BoardRow } from '../../services/songBoard';
import { usePlayerStore } from '../../store/playerStore';
import { songKey } from '../../store/songsStore';
import type { RadioStation } from '../../types/radio';
import { asSong } from '../../utils/songFilter';

export type BoardStatus = 'searching' | 'ready' | 'empty' | 'offline';
type Rows = (BoardRow | null)[];

/** Stations asked at the same time while the board fills. */
const READERS = 5;
const CHANGE_MS = 5000;
/** A title costs about 35 KB, so mobile data gets fewer of them. */
const CHANGE_ON_MOBILE_MS = 15_000;
const FADE_IN_MS = 1200;

const currentUuid = () => usePlayerStore.getState().currentStation?.stationuuid;

/** Where a new song goes: its station's line, then an empty one, then the oldest. */
function lineFor(rows: Rows, next: BoardRow): number {
  const own = rows.findIndex((row) => row?.station.stationuuid === next.station.stationuuid);
  const twin = rows.findIndex((row) => row && songKey(row.song) === songKey(next.song));
  if (own >= 0 || twin >= 0) {
    return twin >= 0 ? -1 : own;
  }
  const empty = rows.indexOf(null);
  if (empty >= 0) {
    return empty;
  }
  let oldest = -1;
  rows.forEach((row, index) => {
    const playing = row?.station.stationuuid === currentUuid();
    if (row && !playing && (oldest < 0 || row.since < (rows[oldest]?.since ?? 0))) {
      oldest = index;
    }
  });
  return oldest;
}

/** Keeps `count` lines filled with songs on air, changing one now and then while `active`. */
export function useSongBoard(band: BoardBand, count: number, active: boolean) {
  const [rows, setRows] = useState<Rows>([]);
  const [status, setStatus] = useState<BoardStatus>('searching');
  const latest = useRef<Rows>([]);
  const network = useNetworkState();
  const connected = network.isConnected !== false;
  const mobile = network.type === NetworkStateType.CELLULAR;

  const show = useCallback((next: Rows) => {
    latest.current = next;
    setRows(next);
  }, []);

  useEffect(() => {
    if (!active || count === 0) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;

    const put = (next: BoardRow) => {
      const lines = latest.current;
      const at = lineFor(lines, next);
      if (at >= 0) {
        show(lines.map((row, index) => (index === at ? next : row)));
      }
    };
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, ms);
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          resolve();
        });
      });

    const run = async () => {
      const kept = latest.current.slice(0, count);
      show([...kept, ...new Array<null>(count - kept.length).fill(null)]);
      if (!connected) {
        setStatus('offline');
        return;
      }
      let pool: RadioStation[];
      try {
        pool = await loadPool(band);
      } catch {
        if (!signal.aborted) {
          setStatus('offline');
        }
        return;
      }
      if (signal.aborted) {
        return;
      }
      let cursor = 0;
      const fill = async () => {
        while (!signal.aborted && cursor < pool.length && latest.current.includes(null)) {
          const row = await readSong(pool[cursor++], signal);
          if (row && !signal.aborted) {
            put(row);
          }
        }
      };
      await Promise.all(Array.from({ length: READERS }, fill));
      if (signal.aborted) {
        return;
      }
      const filled = latest.current.some(Boolean);
      setStatus(filled ? 'ready' : 'empty');
      while (filled && !signal.aborted) {
        await wait(mobile ? CHANGE_ON_MOBILE_MS : CHANGE_MS);
        if (signal.aborted || AppState.currentState !== 'active') {
          continue;
        }
        const row = await readSong(pool[cursor++ % pool.length], signal);
        if (row && !signal.aborted) {
          put(row);
        }
      }
    };
    void run();
    return () => controller.abort();
  }, [active, band, connected, count, mobile, show]);

  // The line playing follows its station, whose next songs the player already reads.
  useEffect(
    () =>
      usePlayerStore.subscribe(({ currentStation, nowPlaying }, previous) => {
        const song =
          nowPlaying && nowPlaying !== previous.nowPlaying && currentStation
            ? asSong(nowPlaying, currentStation.name)
            : null;
        const lines = latest.current;
        const at = lines.findIndex(
          (row) => row?.station.stationuuid === currentStation?.stationuuid,
        );
        const row = lines[at];
        if (song && row && songKey(song) !== songKey(row.song)) {
          const next = { ...row, song, since: Date.now() };
          show(lines.map((line, index) => (index === at ? next : line)));
        }
      }),
    [show],
  );

  /** To call when the band changes: every line goes blank, then fills again. */
  const clear = useCallback(() => {
    show(latest.current.map(() => null));
    setStatus('searching');
  }, [show]);

  const play = useCallback((row: BoardRow) => {
    const player = usePlayerStore.getState();
    if (row.station.stationuuid === currentUuid() && !player.error) {
      if (!player.isPlaying && !player.isBuffering) {
        void player.togglePlay();
      }
      return;
    }
    const queue = latest.current.flatMap((item) => (item ? [item.station] : []));
    void player.playWithFadeIn(row.station, queue, { source: 'browse', durationMs: FADE_IN_MS });
  }, []);

  return { rows, status, clear, play };
}
