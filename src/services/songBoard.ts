import { radioBrowserApi } from '../api/radioBrowserApi';
import { useFavoritesStore } from '../store/favoritesStore';
import type { RadioStation } from '../types/radio';
import { asSong } from '../utils/songFilter';
import { streamUrl } from '../utils/station';
import { fetchStreamSong, type NowPlaying } from './icy';
import { knownPlace, type StationPlace } from './stationPlace';
import { availableBands, bandFilter, distinct, type TunerBand } from './tunerBands';

export type BoardBand = Exclude<TunerBand, 'news'>;

export type BoardRow = {
  station: RadioStation;
  song: NowPlaying;
  place: StationPlace | null;
  /** When the line last changed. */
  since: number;
};

const FETCHED = 160;
/** Recitations and sermons have titles too, but they are not songs. */
const RELIGIOUS =
  /qur.?[aā]n|koran|coran|islam|sheikh|bible|sermon|su?dai?s|قر[آا]ن|سورة|إسلام|الشيخ|القارئ|تراتيل|السنة|قراءات|الفتاوى|الفقه|الأنبياء|الصحابة/i;

const pools = new Map<BoardBand, RadioStation[]>();
/** Stations that gave no title, or no answer: asking them again would waste data. */
const silent = new Set<string>();

export function boardBands(): BoardBand[] {
  const bands = availableBands().filter((band): band is BoardBand => band !== 'news');
  // The whole world first: that is what the board is for.
  return ['world', ...bands.filter((band) => band !== 'world')];
}

function shuffle<T>(items: T[]): T[] {
  const mixed = [...items];
  for (let at = mixed.length - 1; at > 0; at -= 1) {
    const other = Math.floor(Math.random() * (at + 1));
    [mixed[at], mixed[other]] = [mixed[other], mixed[at]];
  }
  return mixed;
}

/** One station of each country, then a second one of each, so no country fills the board. */
function spreadCountries(stations: RadioStation[]): RadioStation[] {
  const byCountry = new Map<string, RadioStation[]>();
  for (const station of stations) {
    const list = byCountry.get(station.countrycode);
    if (list) {
      list.push(station);
    } else {
      byCountry.set(station.countrycode, [station]);
    }
  }
  const countries = shuffle([...byCountry.values()]);
  const longest = Math.max(0, ...countries.map((list) => list.length));
  const spread: RadioStation[] = [];
  for (let turn = 0; turn < longest; turn += 1) {
    for (const list of countries) {
      if (list[turn]) {
        spread.push(list[turn]);
      }
    }
  }
  return spread;
}

/** Stations that may announce their songs, in the order to ask them. */
export async function loadPool(band: BoardBand): Promise<RadioStation[]> {
  if (band === 'favorites') {
    return useFavoritesStore.getState().stations.filter(canAnnounce);
  }
  const cached = pools.get(band);
  if (cached) {
    return cached.filter(canAnnounce);
  }
  const found = await radioBrowserApi.searchStations({
    ...bandFilter(band),
    hidebroken: true,
    limit: FETCHED,
  });
  const pool = spreadCountries(shuffle(distinct(found)));
  if (pool.length) {
    pools.set(band, pool);
  }
  return pool.filter(canAnnounce);
}

function canAnnounce(station: RadioStation): boolean {
  return (
    !station.hls &&
    !silent.has(station.stationuuid) &&
    !RELIGIOUS.test([station.name, station.homepage, station.url, ...station.tags].join(' '))
  );
}

/** What a station is playing now, or null when it isn't a song. */
export async function readSong(
  station: RadioStation,
  signal: AbortSignal,
): Promise<BoardRow | null> {
  let announced: NowPlaying | null = null;
  try {
    announced = await fetchStreamSong(streamUrl(station), station, signal);
  } catch {
    // Too slow, or offline.
  }
  if (signal.aborted) {
    return null;
  }
  if (!announced) {
    silent.add(station.stationuuid);
    return null;
  }
  const song = asSong(announced, station.name);
  return song ? { station, song, place: knownPlace(station), since: Date.now() } : null;
}
