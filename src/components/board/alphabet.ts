/** What a flap can show, in the order of the drum. The first one is blank. */
export const ALPHABET =
  ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,\'&-!?():/+#"…*' +
  'ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÕÖØŒÙÚÛÜÝŸĞİŞŁŃŚŹŻĆĘĄČŠŽŘĚŮŐŰĂȚȘĐ';
/** Letters and digits only, shown while a flap is turning. */
export const PLAIN = 36;
/** A line without separate flaps, for writings whose letters don't stand alone. */
export const STRIP = 255;

const SAME: Record<string, string> = {
  '’': "'",
  '‘': "'",
  '`': "'",
  '´': "'",
  '“': '"',
  '”': '"',
  '–': '-',
  '—': '-',
  _: ' ',
};

const places = new Map([...ALPHABET].map((letter, index) => [letter, index]));

function placeOf(letter: string): number | null {
  const known = places.get(SAME[letter] ?? letter);
  if (known != null) {
    return known;
  }
  const base = places.get(letter.normalize('NFD').charAt(0));
  if (base != null) {
    return base;
  }
  return /\p{L}/u.test(letter) ? null : 0;
}

/** Cuts what matters least first: "(Remastered 2011)", "feat. …", then the end. */
function shorten(text: string, columns: number): string {
  if (text.length <= columns) {
    return text;
  }
  const bare = text.replace(/\s*\([^)]*\)?|\s+(FEAT|FT)\b.*$/g, '').trim() || text;
  return bare.length <= columns ? bare : `${bare.slice(0, columns - 1).trimEnd()}…`;
}

/** The flaps of a line, or null when it can't be written with them (Arabic, Japanese…). */
export function toFlaps(text: string, columns: number): number[] | null {
  const letters = [...shorten(text.normalize('NFC').toUpperCase(), columns)];
  const flaps: number[] = [];
  for (const letter of letters) {
    const place = placeOf(letter);
    if (place == null) {
      return null;
    }
    flaps.push(place);
  }
  while (flaps.length < columns) {
    flaps.push(0);
  }
  return flaps.slice(0, columns);
}
