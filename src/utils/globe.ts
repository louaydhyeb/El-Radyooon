import type { AppLocale } from '../i18n';
import data from '../../assets/globe/places.json';

export type GlobePlace = {
  lat: number;
  lng: number;
  countrycode: string;
  stationCount: number;
  timezone: string | null;
  /** null when stations only gave their country, not a city. */
  names: PlaceNames | null;
  stationIds: string[];
};

/** [English, French or 0 when identical, Arabic or 0 when unknown] */
type PlaceNames = [string, string | 0, string | 0];
type RawPlace = [number, number, string, number, number, PlaceNames | 0, string];
type RawCountry = [string, string | 0, string | 0, number, number];
type Vector = [number, number, number];

const rawPlaces = data.places as unknown as RawPlace[];
const rawCountries = data.countries as unknown as Record<string, RawCountry>;

const UUID_LENGTH = 32;
const RADIANS = Math.PI / 180;
const DAY_MS = 86_400_000;

function splitIds(joined: string): string[] {
  const ids: string[] = [];
  for (let at = 0; at < joined.length; at += UUID_LENGTH) {
    const id = joined.slice(at, at + UUID_LENGTH);
    ids.push(
      [id.slice(0, 8), id.slice(8, 12), id.slice(12, 16), id.slice(16, 20), id.slice(20)].join('-'),
    );
  }
  return ids;
}

/** Unit vector: x towards (0°, 0°), y towards 90° east, z towards the north pole. */
export function toVector(lat: number, lng: number): Vector {
  const cosLat = Math.cos(lat * RADIANS);
  return [
    cosLat * Math.cos(lng * RADIANS),
    cosLat * Math.sin(lng * RADIANS),
    Math.sin(lat * RADIANS),
  ];
}

const vectors = rawPlaces.map(([lat, lng]) => toVector(lat, lng));

export const PLACE_COUNT = rawPlaces.length;

export function placeAt(index: number): GlobePlace {
  const [lat, lng, countrycode, stationCount, timezone, names, ids] = rawPlaces[index];
  return {
    lat,
    lng,
    countrycode,
    stationCount,
    timezone: data.timezones[timezone] ?? null,
    names: names || null,
    stationIds: splitIds(ids),
  };
}

/** Indexes of the closest places, nearest first. */
export function nearestPlaces(lat: number, lng: number, count = 1): number[] {
  const [x, y, z] = toVector(lat, lng);
  const best: { index: number; dot: number }[] = [];
  for (let index = 0; index < vectors.length; index += 1) {
    const vector = vectors[index];
    const dot = x * vector[0] + y * vector[1] + z * vector[2];
    if (best.length < count || dot > best[best.length - 1].dot) {
      const at = best.findIndex((item) => dot > item.dot);
      best.splice(at < 0 ? best.length : at, 0, { index, dot });
      if (best.length > count) {
        best.pop();
      }
    }
  }
  return best.map((item) => item.index);
}

function localized(names: readonly [string, string | 0, string | 0], locale: AppLocale): string {
  const [en, fr, ar] = names;
  return (locale === 'fr' && fr) || (locale === 'ar' && ar) || en;
}

export function countryName(countrycode: string, locale: AppLocale): string {
  const country = rawCountries[countrycode];
  return country ? localized([country[0], country[1], country[2]], locale) : countrycode;
}

export function countryCentre(countrycode: string): { lat: number; lng: number } | null {
  const country = rawCountries[countrycode];
  return country ? { lat: country[3], lng: country[4] } : null;
}

export const countryCodes = Object.keys(rawCountries);

/** The place with the most stations in a country. */
export function mainPlace(countrycode: string): number {
  // The places file is sorted by station count.
  return rawPlaces.findIndex((place) => place[2] === countrycode);
}

/** The time on the wall there, or null when the device doesn't know the time zone. */
export function localTime(place: GlobePlace, now: Date, locale: AppLocale): string | null {
  if (!place.timezone) {
    return null;
  }
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: place.timezone,
    }).format(now);
  } catch {
    return null;
  }
}

export function placeName(place: GlobePlace, locale: AppLocale): string {
  return place.names ? localized(place.names, locale) : countryName(place.countrycode, locale);
}

/** The longitude equivalent to `lng` that is the shortest turn away from `from`. */
export function shortestLng(from: number, lng: number): number {
  return from + ((((lng - from + 180) % 360) + 360) % 360) - 180;
}

/** Where the sun is directly overhead, accurate to about a degree. */
export function sunPosition(date: Date): { lat: number; lng: number } {
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const day = (date.getTime() - yearStart) / DAY_MS;
  const season = ((2 * Math.PI) / 365.24) * (day - 80.2);
  const lat = 23.44 * Math.sin(season);
  const orbit = ((2 * Math.PI) / 365.24) * (day - 81);
  const equationOfTime =
    9.87 * Math.sin(2 * orbit) - 7.53 * Math.cos(orbit) - 1.5 * Math.sin(orbit);
  const minutes = (date.getTime() % DAY_MS) / 60_000;
  return { lat, lng: shortestLng(0, (720 - minutes - equationOfTime) / 4) };
}
