import type { NowPlaying } from '../services/icy';

/** What stations send between songs, or instead of them. */
const NOT_A_SONG =
  /\b(advert\w*|publicit\w*|werbung|commercials?|jingles?|promos?|spots?|station id|adwtag\w*|live365|news|podcast|live ?show|live ?stream|on air|en direct|en directo|radio show|nachrichten|wetter|digital web|unknown|untitled|no title)\b/i;
/** Recitations: "سورة الرعد", or a title that is only "Al-Anfal". */
const RECITATION = /سورة|فتاوى|العلماء|القارئ|الشيخ/;
const CHAPTER = /^(a[a-z]{1,2})[-'’][a-z'’]+$/i;
const LINK = /https?:|\.mp3|www\.|_com|\b[\w-]+\.(com|net|org|fm|de|fr|eu|tv|radio)\b/i;
/** iHeart and others send their own fields: text="…" song_spot="…". */
const FIELDS = /\w+="/;
const MAX_LENGTH = 90;

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Removes what some stations add after the title: "My Maker | FM4 Sounds Like FM4". */
function trimExtras(text: string): string {
  return (
    text
      .split(/\s+[|•]\s+/)[0]
      // Cut by the station itself: "Ansek - (Extrait".
      .replace(/[\s-]*\([^)]*$/, '')
      .replace(/\s*(\[[^\]]*\]|§\d+)\s*$/, '')
      // A file's number: "514-", "008 ". Not "50 Cent".
      .replace(/^(\d{3}[-_.]|0\d+[\s\-_.])\s*(?=\p{L})/u, '')
      .trim()
  );
}

/** The song a station announces, or null when it is an ad, a slogan, a program or a code. */
export function asSong(nowPlaying: NowPlaying | null, stationName: string): NowPlaying | null {
  if (!nowPlaying) {
    return null;
  }
  const song = { artist: trimExtras(nowPlaying.artist), title: trimExtras(nowPlaying.title) };
  const { artist, title } = song;
  const whole = `${artist} ${title}`;
  const letters = (text: string) => (text.match(/\p{L}/gu) ?? []).length;
  const station = plain(stationName);
  if (
    letters(artist) < 2 ||
    letters(title) < 1 ||
    whole.length > MAX_LENGTH ||
    plain(artist) === plain(title) ||
    NOT_A_SONG.test(whole) ||
    LINK.test(whole) ||
    RECITATION.test(whole) ||
    CHAPTER.test(title) ||
    FIELDS.test(whole)
  ) {
    return null;
  }
  // A short name such as "RTL" or "Jazz" can be part of a real title.
  const isStation = (text: string) =>
    plain(text) === station || (station.length > 5 && plain(text).includes(station));
  // "90s90s" on "90s90s Hits" is the station speaking of itself.
  const named = plain(artist);
  const isItself = named.length > 4 && station.includes(named);
  return isItself || isStation(artist) || isStation(title) ? null : song;
}
