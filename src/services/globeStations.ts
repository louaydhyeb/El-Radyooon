import { radioBrowserApi } from '../api/radioBrowserApi';
import type { RadioStation } from '../types/radio';
import { nearestPlaces, placeAt } from '../utils/globe';

const NEIGHBOURS = 4;
const STATIONS_PER_NEIGHBOUR = 3;

const placeOfStation = new Map<string, number>();
const loaded = new Map<number, RadioStation[]>();

/** Which globe place a station was loaded for. */
export function placeIndexOf(stationuuid: string | undefined): number | undefined {
  return stationuuid ? placeOfStation.get(stationuuid) : undefined;
}

/**
 * Working stations of a place, most popular first, followed by some from the nearest places so
 * there is something to skip to when a stream is dead. Cached until the app restarts.
 */
export async function loadPlaceStations(index: number): Promise<RadioStation[]> {
  const cached = loaded.get(index);
  if (cached) {
    return cached;
  }
  const place = placeAt(index);
  const ids = [...place.stationIds];
  ids.forEach((id) => placeOfStation.set(id, index));
  for (const near of nearestPlaces(place.lat, place.lng, NEIGHBOURS + 1)) {
    if (near === index) {
      continue;
    }
    for (const id of placeAt(near).stationIds.slice(0, STATIONS_PER_NEIGHBOUR)) {
      placeOfStation.set(id, near);
      ids.push(id);
    }
  }
  const found = new Map(
    (await radioBrowserApi.getStationsByUuid(ids)).map((station) => [station.stationuuid, station]),
  );
  const stations = ids
    .map((id) => found.get(id))
    .filter((station): station is RadioStation => station?.lastcheckok === true);
  loaded.set(index, stations);
  return stations;
}
