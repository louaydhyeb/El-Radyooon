import type { RadioStation } from '../types/radio';

/** The tuner's scale, in MHz. */
export const MIN_FREQUENCY = 87.5;
export const MAX_FREQUENCY = 108;
/** How far from a station it can still be caught. */
const CATCH_RANGE = 0.3;
const CATCH_FLAT = 0.05;
const MIN_GAP = 0.5;
const EDGE = 0.4;

export type DialStation = { station: RadioStation; frequency: number };

function round(frequency: number) {
  return Math.round(frequency * 10) / 10;
}

/** The FM frequency many stations have in their name, such as "Mosaïque 94.9". */
function frequencyInName(name: string): number | null {
  for (const match of name.matchAll(/\d+(?:[.,]\d+)?/g)) {
    const value = Number(match[0].replace(',', '.'));
    const isFrequency =
      /[.,]/.test(match[0]) || /^\s*(fm|mhz)\b/i.test(name.slice(match.index + match[0].length));
    if (isFrequency && value >= MIN_FREQUENCY + EDGE && value <= MAX_FREQUENCY - EDGE) {
      return round(value);
    }
  }
  return null;
}

/** 0–1, always the same for a station. */
function hash(text: string): number {
  let value = 0;
  for (let i = 0; i < text.length; i += 1) {
    value = (value * 31 + text.charCodeAt(i)) >>> 0;
  }
  return (value % 1000) / 1000;
}

function widestGap(dial: DialStation[]): [number, number] {
  const stops = [MIN_FREQUENCY, ...dial.map((item) => item.frequency), MAX_FREQUENCY];
  let at = 1;
  for (let i = 2; i < stops.length; i += 1) {
    if (stops[i] - stops[i - 1] > stops[at] - stops[at - 1]) {
      at = i;
    }
  }
  return [stops[at - 1], stops[at]];
}

/**
 * Adds a station without moving the others: at the frequency in its name when that is free,
 * otherwise in the widest gap. `dial` is sorted by frequency, and so is the result.
 */
export function addToDial(dial: DialStation[], station: RadioStation): DialStation[] {
  const named = frequencyInName(station.name);
  let frequency = named;
  if (named == null || dial.some((item) => Math.abs(item.frequency - named) < MIN_GAP)) {
    const [from, to] = widestGap(dial);
    frequency = round(from + (to - from) * (0.35 + 0.3 * hash(station.stationuuid)));
  }
  return [...dial, { station, frequency: frequency as number }].sort(
    (a, b) => a.frequency - b.frequency,
  );
}

export function buildDial(stations: RadioStation[]): DialStation[] {
  // Named frequencies first, so that they are still free.
  const named = stations.filter((station) => frequencyInName(station.name) != null);
  const others = stations.filter((station) => frequencyInName(station.name) == null);
  return [...named, ...others].reduce<DialStation[]>(addToDial, []);
}

/** Index of the closest frequency, or -1 when there are none. */
export function nearestIndex(frequencies: number[], frequency: number): number {
  'worklet';
  let best = -1;
  for (let i = 0; i < frequencies.length; i += 1) {
    if (
      best < 0 ||
      Math.abs(frequencies[i] - frequency) < Math.abs(frequencies[best] - frequency)
    ) {
      best = i;
    }
  }
  return best;
}

/** 0 between stations, 1 right on one. */
export function reception(frequencies: number[], frequency: number): number {
  'worklet';
  const nearest = nearestIndex(frequencies, frequency);
  if (nearest < 0) {
    return 0;
  }
  const distance = Math.abs(frequencies[nearest] - frequency);
  return Math.min(1, Math.max(0, 1 - (distance - CATCH_FLAT) / CATCH_RANGE));
}
