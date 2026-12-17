import { degreesBetween, sunPosition } from './globe';

/** What the sky looks like from a place. Heights are in degrees above the horizon. */
export type Sky = {
  sunHeight: number;
  /** -1 to 1, from the left of the window to its right. */
  sunSide: number;
  moonHeight: number;
  moonSide: number;
  /** How far the moon is ahead of the sun, in radians: 0 is new, half a turn is full. */
  moonAge: number;
  /** -1 in the southern hemisphere, where the moon is seen upside down. */
  hemisphere: number;
};

type LatLng = { lat: number; lng: number };

const RADIANS = Math.PI / 180;
const DAY_MS = 86_400_000;
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const MONTH_DAYS = 29.530588853;
const YEAR_DAYS = 365.24;
const TILT = 23.44;
/** Around the March equinox, when the sun crosses the equator. */
const EQUINOX_DAY = 80.2;

/** 0 to 1 over a lunar month, starting at the new moon. Right to within about half a day. */
export function moonPhase(date: Date): number {
  const months = (date.getTime() - NEW_MOON) / DAY_MS / MONTH_DAYS;
  return months - Math.floor(months);
}

/** Where the moon is overhead, to within a few degrees: enough to place it in a drawing. */
function moonPosition(date: Date): LatLng {
  const ahead = moonPhase(date) * 360;
  const day = (date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / DAY_MS;
  const along = (360 / YEAR_DAYS) * (day - EQUINOX_DAY) + ahead;
  return {
    lat: Math.asin(Math.sin(TILT * RADIANS) * Math.sin(along * RADIANS)) / RADIANS,
    lng: sunPosition(date).lng + ahead,
  };
}

/** The window faces the equator, so that the sun crosses it from one side to the other. */
export function skyAt(place: LatLng, date: Date): Sky {
  const hemisphere = place.lat < 0 ? -1 : 1;
  const sun = sunPosition(date);
  const moon = moonPosition(date);
  const side = (body: LatLng) => hemisphere * Math.sin((place.lng - body.lng) * RADIANS);
  return {
    sunHeight: 90 - degreesBetween(place, sun),
    sunSide: side(sun),
    moonHeight: 90 - degreesBetween(place, moon),
    moonSide: side(moon),
    moonAge: moonPhase(date) * 2 * Math.PI,
    hemisphere,
  };
}

/** For a radio that comes from nowhere known: a clear night without a moon. */
export const UNKNOWN_SKY: Sky = {
  sunHeight: -30,
  sunSide: 0,
  moonHeight: -30,
  moonSide: 0,
  moonAge: 0,
  hemisphere: 1,
};
