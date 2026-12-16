import type { Song } from '../store/songsStore';

type SongText = Pick<Song, 'artist' | 'title' | 'stationName'>;

/** ICY parsing uses the station name as the artist when a stream sends only a title. */
export function songArtist(song: SongText): string | null {
  return song.artist && song.artist !== song.stationName ? song.artist : null;
}

export function songLabel(song: SongText): string {
  const artist = songArtist(song);
  return artist ? `${artist} — ${song.title}` : song.title;
}

function searchTerms(song: SongText): string {
  return encodeURIComponent([songArtist(song), song.title].filter(Boolean).join(' '));
}

export function spotifySearchUrl(song: SongText): string {
  return `https://open.spotify.com/search/${searchTerms(song)}`;
}

export function youtubeSearchUrl(song: SongText): string {
  return `https://www.youtube.com/results?search_query=${searchTerms(song)}`;
}
