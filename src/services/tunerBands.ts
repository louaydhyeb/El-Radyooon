import { getLocales } from 'expo-localization';
import { radioBrowserApi } from '../api/radioBrowserApi';
import { useFavoritesStore } from '../store/favoritesStore';
import type { RadioStation, StationSearchParams } from '../types/radio';

export const TUNER_BANDS = [
  'favorites',
  'local',
  'world',
  'jazz',
  'electronic',
  'rock',
  'news',
  'lofi',
] as const;
export type TunerBand = (typeof TUNER_BANDS)[number];

const STATIONS_PER_BAND = 24;
/** More than needed, as the directory lists many stations several times. */
const FETCHED = 70;
const MIN_FAVORITES = 3;

const loaded = new Map<TunerBand, RadioStation[]>();

/** The listener's country, or '' when the phone doesn't say. */
export function localCountry(): string {
  return getLocales()[0]?.regionCode ?? '';
}

/** Bands worth showing: no favorites band without favorites, no local band without a country. */
export function availableBands(): TunerBand[] {
  const hasFavorites = useFavoritesStore.getState().stations.length > 0;
  return TUNER_BANDS.filter(
    (band) =>
      (band !== 'favorites' || hasFavorites) && (band !== 'local' || Boolean(localCountry())),
  );
}

export function firstBand(): TunerBand {
  if (useFavoritesStore.getState().stations.length >= MIN_FAVORITES) {
    return 'favorites';
  }
  return localCountry() ? 'local' : 'world';
}

/** Drops the stations the directory lists several times under almost the same name. */
export function distinct(stations: RadioStation[]): RadioStation[] {
  const byName = new Map<string, RadioStation>();
  for (const station of stations) {
    const name = station.name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    if (!byName.has(name)) {
      byName.set(name, station);
    }
  }
  return [...byName.values()];
}

/** What to ask the directory for. Favorites don't come from there. */
export function bandFilter(band: Exclude<TunerBand, 'favorites'>): StationSearchParams {
  switch (band) {
    case 'world':
      return {};
    case 'local':
      return { countrycode: localCountry() };
    default:
      return { tag: band };
  }
}

/** The most listened-to stations of a band. Cached until the app restarts, except favorites. */
export async function loadBand(band: TunerBand): Promise<RadioStation[]> {
  if (band === 'favorites') {
    return useFavoritesStore.getState().stations.slice(0, STATIONS_PER_BAND);
  }
  const cached = loaded.get(band);
  if (cached) {
    return cached;
  }
  const stations = distinct(
    await radioBrowserApi.searchStations({ ...bandFilter(band), hidebroken: true, limit: FETCHED }),
  ).slice(0, STATIONS_PER_BAND);
  if (stations.length) {
    loaded.set(band, stations);
  }
  return stations;
}
