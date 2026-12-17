import { radioBrowserApi } from '../api/radioBrowserApi';
import type { AppLocale } from '../i18n';
import type { RadioStation } from '../types/radio';
import {
  countryCentre,
  countryName,
  countryTimezone,
  degreesBetween,
  nearestPlaces,
  placeAt,
  placeName,
  placeOfStationId,
  type GlobePlace,
} from '../utils/globe';

export type StationPlace = {
  lat: number;
  lng: number;
  countrycode: string;
  /** null when all that is known is the country. */
  city: GlobePlace | null;
  timezone: string | null;
};

type Position = { lat: number; lng: number };

/** About 45 km: farther than that, a station isn't from the nearest city. */
const CITY_DEGREES = 0.4;
/** About 330 km: beyond, the coordinates are more likely wrong than in the wild. */
const COUNTRY_DEGREES = 3;
const NEIGHBOURS = 12;

const positions = new Map<string, Position | null>();

function fromGlobe(index: number): StationPlace | null {
  const place = placeAt(index);
  // Without a name, the place stands for the whole country.
  return place.names
    ? {
        lat: place.lat,
        lng: place.lng,
        countrycode: place.countrycode,
        city: place,
        timezone: place.timezone,
      }
    : null;
}

/** The directory's coordinates are typed in by anyone, so they must agree with the country. */
function fromPosition(position: Position, countrycode: string): StationPlace | null {
  const near = nearestPlaces(position.lat, position.lng, NEIGHBOURS)
    .map(placeAt)
    .find((place) => place.names && (!countrycode || place.countrycode === countrycode));
  if (!near) {
    return null;
  }
  const away = degreesBetween(position, near);
  if (away > COUNTRY_DEGREES) {
    return null;
  }
  return {
    ...position,
    countrycode: near.countrycode,
    city: away <= CITY_DEGREES ? near : null,
    timezone: near.timezone,
  };
}

function fromCountry(countrycode: string): StationPlace | null {
  const centre = countryCentre(countrycode);
  return centre
    ? { ...centre, countrycode, city: null, timezone: countryTimezone(countrycode, new Date()) }
    : null;
}

/** The best that is known without asking the directory. */
export function knownPlace(station: RadioStation): StationPlace | null {
  const index = placeOfStationId(station.stationuuid);
  const position = station.position ?? positions.get(station.stationuuid);
  return (
    (index == null ? null : fromGlobe(index)) ??
    (position ? fromPosition(position, station.countrycode) : null) ??
    fromCountry(station.countrycode)
  );
}

/** Favorites saved by older versions have no coordinates: asks the directory, once. */
export async function findPlace(station: RadioStation): Promise<StationPlace | null> {
  const { stationuuid } = station;
  const known = knownPlace(station);
  if (known?.city || station.position !== undefined || positions.has(stationuuid)) {
    return known;
  }
  const [found] = await radioBrowserApi.getStationsByUuid([stationuuid]);
  positions.set(stationuuid, found?.position ?? null);
  return knownPlace(station);
}

export function stationPlaceName(place: StationPlace, locale: AppLocale): string {
  return place.city ? placeName(place.city, locale) : countryName(place.countrycode, locale);
}
