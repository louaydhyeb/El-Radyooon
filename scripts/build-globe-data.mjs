/**
 * Builds the living globe's bundled data. Run by hand before a release:
 *
 *   node scripts/build-globe-data.mjs
 *
 * Writes to assets/globe/:
 * - places.json: where stations are, and which to play there.
 * - dots.png, a lat/lng map read without smoothing. Each pixel points to its nearest place, so the
 *   shader can draw perfectly round dots at any zoom: R, G = direction, B = size (0 = none near).
 * - land.png, a lat/lng map read with smoothing: R = signed distance to the coast (128 = coast,
 *   more = land), G = glow of the stations around.
 *
 * Sources: Radio Browser (stations), Natural Earth (land, countries, cities; public domain),
 * and Google's DSPL country coordinates, which many Radio Browser entries use as a placeholder.
 */
import { Buffer } from 'node:buffer';
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const OUT = new URL('../assets/globe/', import.meta.url);
const NATURAL_EARTH =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/';
const COUNTRY_CENTRES =
  'https://raw.githubusercontent.com/google/dspl/master/samples/google/canonical/countries.csv';
const RADIO_BROWSER = 'https://de1.api.radio-browser.info/json/stations/search';

const CELL_DEGREES = 0.25;
const STATIONS_PER_PLACE = 8;
const CITY_RADIUS_KM = 45;
const COUNTRY_MARGIN_DEGREES = 1;
const WIDTH = 2048;
const HEIGHT = 1024;
/** Reach of the direction in dots.png and of the distance in land.png. Must match the shader. */
const DOT_RANGE_DEGREES = 2.5;
const COAST_RANGE_DEGREES = 1.5;
const GLOW_DEGREES = 1.1;

const rad = (degrees) => (degrees * Math.PI) / 180;

async function fetchOk(url, init) {
  const response = await fetch(url, {
    ...init,
    headers: { 'User-Agent': 'ElRadyooon/1.3', ...init?.headers },
  });
  if (!response.ok) {
    throw new Error(`${url}: HTTP ${response.status}`);
  }
  return response;
}

const naturalEarth = async (name) =>
  (await (await fetchOk(`${NATURAL_EARTH}${name}.geojson`)).json()).features;

function distanceKm(aLat, aLng, bLat, bLng) {
  const cosine =
    Math.sin(rad(aLat)) * Math.sin(rad(bLat)) +
    Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.cos(rad(aLng - bLng));
  return 6371 * Math.acos(Math.min(1, Math.max(-1, cosine)));
}

function polygonsOf(geometry) {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
}

// --- Load ---------------------------------------------------------------------------------

const [land, countryFeatures, cityFeatures, centresCsv, rawStations] = await Promise.all([
  naturalEarth('ne_50m_land'),
  naturalEarth('ne_50m_admin_0_countries'),
  naturalEarth('ne_10m_populated_places'),
  fetchOk(COUNTRY_CENTRES).then((response) => response.text()),
  fetchOk(RADIO_BROWSER, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      has_geo_info: true,
      hidebroken: true,
      order: 'clickcount',
      reverse: true,
      limit: 100000,
    }),
  }).then((response) => response.json()),
]);

const centres = new Map(
  centresCsv
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(','))
    .filter(([, lat, lng]) => lat && lng)
    .map(([code, lat, lng]) => [code, { lat: Number(lat), lng: Number(lng) }]),
);

const countryInfo = new Map();
for (const { properties, geometry } of countryFeatures) {
  const code = properties.ISO_A2_EH;
  if (!/^[A-Z]{2}$/.test(code)) {
    continue;
  }
  const info = countryInfo.get(code) ?? {
    names: [properties.NAME_EN, properties.NAME_FR, properties.NAME_AR],
    label: { lat: properties.LABEL_Y, lng: properties.LABEL_X },
    boxes: [],
  };
  for (const [ring] of polygonsOf(geometry)) {
    const lngs = ring.map(([lng]) => lng);
    const lats = ring.map(([, lat]) => lat);
    info.boxes.push([
      Math.min(...lngs) - COUNTRY_MARGIN_DEGREES,
      Math.min(...lats) - COUNTRY_MARGIN_DEGREES,
      Math.max(...lngs) + COUNTRY_MARGIN_DEGREES,
      Math.max(...lats) + COUNTRY_MARGIN_DEGREES,
    ]);
  }
  countryInfo.set(code, info);
}

const cities = cityFeatures.map(({ properties, geometry }) => ({
  lat: geometry.coordinates[1],
  lng: geometry.coordinates[0],
  code: properties.ISO_A2,
  population: properties.POP_MAX ?? 0,
  names: [properties.NAME_EN || properties.NAME, properties.NAME_FR, properties.NAME_AR],
  timezone: properties.TIMEZONE,
}));

// --- Group stations into places -------------------------------------------------------------

let rejected = 0;
const cells = new Map();
for (const station of rawStations) {
  const { geo_lat: lat, geo_long: lng, countrycode } = station;
  const code = (countrycode || '').toUpperCase();
  const valid =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 85 &&
    Math.abs(lng) <= 180 &&
    !(Math.abs(lat) < 0.01 && Math.abs(lng) < 0.01);
  const info = countryInfo.get(code);
  const inside =
    info?.boxes.some(([w, s, e, n]) => lng >= w && lng <= e && lat >= s && lat <= n) ?? false;
  if (!valid || !inside) {
    rejected += 1;
    continue;
  }
  const centre = centres.get(code);
  const isCentre =
    centre != null && Math.abs(centre.lat - lat) < 0.02 && Math.abs(centre.lng - lng) < 0.02;
  const key = isCentre
    ? `${code}:centre`
    : `${code}:${Math.round(lat / CELL_DEGREES)}:${Math.round(lng / CELL_DEGREES)}`;
  const cell = cells.get(key) ?? { code, isCentre, points: [], ids: [] };
  cell.points.push([lat, lng]);
  cell.ids.push(station.stationuuid);
  cells.set(key, cell);
}

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const round = (value) => Math.round(value * 100) / 100;
const compactNames = ([en, fr, ar]) => [en, fr && fr !== en ? fr : 0, ar || 0];

const timezones = [];
const timezoneIndex = (name) => {
  if (!name) {
    return -1;
  }
  const index = timezones.indexOf(name);
  return index >= 0 ? index : timezones.push(name) - 1;
};

// Offsets in January and July, enough to tell zones apart. Null when the zone is unknown.
const offsetCache = new Map();
function offsetsOf(timeZone) {
  if (!offsetCache.has(timeZone)) {
    let offsets = null;
    try {
      const format = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'longOffset' });
      offsets = [0, 6]
        .map((month) => format.formatToParts(new Date(Date.UTC(2026, month, 15))))
        .map((parts) => parts.find((part) => part.type === 'timeZoneName').value)
        .join();
    } catch {
      // Natural Earth has a few names that no longer exist.
    }
    offsetCache.set(timeZone, offsets);
  }
  return offsetCache.get(timeZone);
}

// Older Node versions have a `timeZones` property instead of the method.
const zonesOf = (code) => {
  const locale = new Intl.Locale(`und-${code}`);
  return locale.getTimeZones?.() ?? locale.timeZones ?? [];
};
if (zonesOf('GB')[0] !== 'Europe/London') {
  throw new Error('This Node version cannot list the time zones of a country.');
}

/** Natural Earth gives some cities another country's zone, such as Sydney's for Cardiff. */
function timezoneFor(code, lat, lng) {
  const zones = zonesOf(code);
  const offsets = new Set(zones.map(offsetsOf));
  if (offsets.size === 1) {
    return zones[0];
  }
  let best = null;
  let bestKm = Infinity;
  for (const city of cities) {
    if (city.code !== code || !city.timezone || !offsets.has(offsetsOf(city.timezone))) {
      continue;
    }
    const km = distanceKm(lat, lng, city.lat, city.lng);
    if (km < bestKm) {
      best = city.timezone;
      bestKm = km;
    }
  }
  return best;
}

const places = [...cells.values()]
  .map((cell) => {
    const lat = mean(cell.points.map(([value]) => value));
    const lng = mean(cell.points.map(([, value]) => value));
    let named = null;
    for (const city of cities) {
      if (city.code !== cell.code) {
        continue;
      }
      const km = distanceKm(lat, lng, city.lat, city.lng);
      // Prefer the well-known city over a suburb that happens to be closer.
      if (km < CITY_RADIUS_KM && (!named || city.population > named.population * 4 || km < 8)) {
        if (!named || city.population > named.population) {
          named = city;
        }
      }
    }
    return {
      lat: round(lat),
      lng: round(lng),
      code: cell.code,
      count: cell.ids.length,
      timezone: timezoneIndex(timezoneFor(cell.code, lat, lng)),
      names: cell.isCentre || !named ? 0 : compactNames(named.names),
      ids: cell.ids.slice(0, STATIONS_PER_PLACE).map((id) => id.replaceAll('-', '')),
    };
  })
  .sort((a, b) => b.count - a.count);

const countries = {};
for (const code of [...new Set(places.map((place) => place.code))].sort()) {
  const { names, label } = countryInfo.get(code);
  countries[code] = [...compactNames(names), round(label.lat), round(label.lng)];
}

const json = JSON.stringify({
  generatedAt: new Date().toISOString().slice(0, 10),
  stationCount: places.reduce((sum, place) => sum + place.count, 0),
  timezones,
  countries,
  // [lat, lng, country, stationCount, timezoneIndex, names | 0, stationIds]
  places: places.map((p) => [p.lat, p.lng, p.code, p.count, p.timezone, p.names, p.ids.join('')]),
});
writeFileSync(new URL('places.json', OUT), json);

// --- Paint the maps ---------------------------------------------------------------------------

const TEXEL = 360 / WIDTH;
const wrap = (x) => ((x % WIDTH) + WIDTH) % WIDTH;
const byte = (value) => Math.min(255, Math.max(0, Math.round(value)));

/** Calls `visit(index, east, north)` for pixels around a point, with the offset to it in degrees. */
function around(lat, lng, reach, visit) {
  const squash = Math.max(0.08, Math.cos(rad(lat)));
  const rows = Math.ceil(reach / TEXEL) + 1;
  const columns = Math.min(WIDTH / 2, Math.ceil(reach / TEXEL / squash) + 1);
  const centreY = Math.floor((90 - lat) / TEXEL);
  const centreX = Math.floor((lng + 180) / TEXEL);
  for (let y = Math.max(0, centreY - rows); y <= Math.min(HEIGHT - 1, centreY + rows); y += 1) {
    const north = lat - (90 - (y + 0.5) * TEXEL);
    for (let x = centreX - columns; x <= centreX + columns; x += 1) {
      const east = (lng - (-180 + (x + 0.5) * TEXEL)) * squash;
      visit(y * WIDTH + wrap(x), east, north);
    }
  }
}

const dots = new Uint8Array(WIDTH * HEIGHT * 3);
const nearestDot = new Float32Array(WIDTH * HEIGHT).fill(DOT_RANGE_DEGREES);
const glow = new Float32Array(WIDTH * HEIGHT);
for (const place of places) {
  const size = byte(60 + 73 * Math.log10(place.count));
  around(place.lat, place.lng, DOT_RANGE_DEGREES, (index, east, north) => {
    const distance = Math.hypot(east, north);
    if (distance < nearestDot[index]) {
      nearestDot[index] = distance;
      dots[index * 3] = byte(128 + (east / DOT_RANGE_DEGREES) * 127);
      dots[index * 3 + 1] = byte(128 + (north / DOT_RANGE_DEGREES) * 127);
      dots[index * 3 + 2] = size;
    }
  });
  const weight = 0.35 + 0.3 * Math.log10(place.count);
  around(place.lat, place.lng, GLOW_DEGREES * 3, (index, east, north) => {
    glow[index] +=
      weight * Math.exp(-(east * east + north * north) / (GLOW_DEGREES * GLOW_DEGREES));
  });
}

const coverage = new Float32Array(WIDTH * HEIGHT);
const coast = new Float32Array(WIDTH * HEIGHT).fill(COAST_RANGE_DEGREES);
const SUBROWS = 4;
for (const { geometry } of land) {
  for (const rings of polygonsOf(geometry)) {
    for (let row = 0; row < HEIGHT * SUBROWS; row += 1) {
      const lat = 90 - ((row + 0.5) / (HEIGHT * SUBROWS)) * 180;
      const crossings = [];
      for (const ring of rings) {
        for (let i = 1; i < ring.length; i += 1) {
          const [x1, y1] = ring[i - 1];
          const [x2, y2] = ring[i];
          if (y1 > lat !== y2 > lat) {
            crossings.push(x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1));
          }
        }
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const from = (crossings[i] + 180) / TEXEL;
        const to = (crossings[i + 1] + 180) / TEXEL;
        for (let x = Math.max(0, Math.floor(from)); x < Math.min(WIDTH, Math.ceil(to)); x += 1) {
          const index = Math.floor(row / SUBROWS) * WIDTH + x;
          coverage[index] += (Math.min(to, x + 1) - Math.max(from, x)) / SUBROWS;
        }
      }
    }
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i += 1) {
        const [x1, y1] = ring[i - 1];
        const [x2, y2] = ring[i];
        // The map's own edges, where polygons are cut, are not coasts.
        const cut = (Math.abs(x1) > 179.9 && Math.abs(x2) > 179.9) || (y1 < -89 && y2 < -89);
        if (cut) {
          continue;
        }
        const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 1.5);
        for (let step = 0; step < steps; step += 1) {
          const at = (t) => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
          const [aLng, aLat] = at(step / steps);
          const [bLng, bLat] = at((step + 1) / steps);
          const squash = Math.max(0.08, Math.cos(rad(aLat)));
          const dx = (bLng - aLng) * squash;
          const dy = bLat - aLat;
          const length2 = dx * dx + dy * dy || 1e-12;
          around(aLat, aLng, COAST_RANGE_DEGREES + Math.sqrt(length2), (index, east, north) => {
            const t = Math.min(1, Math.max(0, -(east * dx + north * dy) / length2));
            const distance = Math.hypot(east + dx * t, north + dy * t);
            if (distance < coast[index]) {
              coast[index] = distance;
            }
          });
        }
      }
    }
  }
}

const landMap = new Uint8Array(WIDTH * HEIGHT * 3);
for (let index = 0; index < WIDTH * HEIGHT; index += 1) {
  const signed = coverage[index] >= 0.5 ? coast[index] : -coast[index];
  landMap[index * 3] = byte(128 + (signed / COAST_RANGE_DEGREES) * 127);
  landMap[index * 3 + 1] = byte(255 * (1 - Math.exp(-glow[index] * 0.45)));
}

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return ~crc >>> 0;
}

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(data.length, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(body), body.length + 4);
  return chunk;
}

function encodePng(pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(WIDTH, 0);
  header.writeUInt32BE(HEIGHT, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const stride = WIDTH * 3;
  const filtered = Buffer.alloc((stride + 1) * HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) {
    filtered[y * (stride + 1)] = 2; // "Up" filter: neighbouring rows are nearly identical.
    for (let x = 0; x < stride; x += 1) {
      const above = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      filtered[y * (stride + 1) + 1 + x] = pixels[y * stride + x] - above;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(filtered, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const dotsPng = encodePng(dots);
const landPng = encodePng(landMap);
writeFileSync(new URL('dots.png', OUT), dotsPng);
writeFileSync(new URL('land.png', OUT), landPng);

const kb = (length) => `${Math.round(length / 1024)} KB`;
console.log(
  `${places.length} places in ${Object.keys(countries).length} countries, ` +
    `${rejected} stations rejected, places.json ${kb(json.length)}, ` +
    `dots.png ${kb(dotsPng.length)}, land.png ${kb(landPng.length)}`,
);
