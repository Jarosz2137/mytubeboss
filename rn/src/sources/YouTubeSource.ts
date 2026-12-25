import { unpack } from '../lib/genres';
import { downloadTrack } from '../engine/download';
import { engine } from '../engine/engine';
import type { ItemKind, MusicSource, ResolvedAudio, Section, Track } from './MusicSource';

// Private build only: YouTube through the headless engine (rn/engine, yt.js + po.js).
// The public Dripring build ships without this file.

type YtItem = { type: string; id: string; title: string; subtitle?: string; duration?: number; thumb?: string; album?: { name?: string }; artistId?: string; artists?: { name?: string; channel_id?: string; id?: string }[] };
type YtSection = { title: string; items: YtItem[]; kind?: 'quick' | 'again' | 'normal'; strapline?: string };

const PLAYABLE = new Set(['song', 'video', 'non_music_track']);
export const isPlayable = (x: YtItem) => PLAYABLE.has(x.type) && /^[\w-]{11}$/.test(x.id || '');

const KINDS: Record<string, ItemKind> = { song: 'song', video: 'video', non_music_track: 'song', playlist: 'playlist', album: 'album', artist: 'artist' };
// Same classification as Boss kindOf(): playable first, then artists/channels (UC…), albums (MPR…), else playlist.
const kindOf = (x: YtItem): ItemKind => {
  if (isPlayable(x)) return KINDS[x.type] === 'video' ? 'video' : 'song';
  const id = x.id || '';
  if (x.type === 'artist' || x.type === 'library_artist' || id.startsWith('UC')) return 'artist';
  if (x.type === 'album' || id.startsWith('MPR')) return 'album';
  return 'playlist';
};
// Video rows carry "Channel • 43 tys. wyświetleń" (or a type label / duration) in the subtitle: keep the names only.
const NOT_ARTIST = /^(utwór|teledysk|album|singiel|ep|playlista|wykonawca|podcast|odcinek|song|video|single|playlist|artist|episode)$/i;
const artistOf = (sub?: string) => (sub || '').split(' • ').map((x) => x.trim())
  .filter((x) => x && !NOT_ARTIST.test(x) && !/odtworze|wyświetle|views|plays|subskryb|^\d+:\d+$/i.test(x)).join(' • ');
const plainTrack = (x: YtItem): Track => ({
  kind: kindOf(x),
  id: x.id,
  title: x.title,
  artist: artistOf(x.subtitle),
  album: x.album?.name,
  durationSec: x.duration || undefined,
  artworkUrl: x.thumb || undefined,
  artistId: x.artistId || undefined,
  artists: (() => {
    const a = (x.artists || []).map((r) => ({ name: String(r?.name || '').trim(), id: r?.channel_id || (r?.id && String(r.id).startsWith('UC') ? r.id : undefined) })).filter((r) => r.name);
    return a.length ? a : undefined;
  })(),
  source: 'youtube',
});
/** Fan uploads get their real artist from the title; the uploader's page is not the artist's. */
export const toTrack = (x: YtItem): Track => { const t = plainTrack(x), u = unpack(t); return u === t ? t : { ...u, artistId: undefined, artists: undefined }; };

// Sections keep albums/playlists too (as tracks with their id) so screens can open them;
// the player only accepts playable items.
const toSections = (list: YtSection[]): Section[] =>
  (list || []).map((s) => ({ title: s.title, kind: s.kind, strapline: s.strapline || undefined, items: (s.items || []).map(toTrack) })).filter((s) => s.items.length);

/** Home feed with YouTube's filter chips (Boss yt.home). */
export async function youtubeHome(filter?: string | null) {
  const r = await engine.call<{ chips: string[]; sections: YtSection[] }>('home', filter || undefined);
  return { chips: (r.chips || []).map(String), sections: toSections(r.sections) };
}

export const YouTubeSource: MusicSource = {
  id: 'youtube',
  search: async (q) => toSections(await engine.call<YtSection[]>('search', q)),
  home: async () => toSections((await engine.call<{ sections: YtSection[] }>('home')).sections),
  playlist: async (id) => {
    const p = await engine.call<{ title: string; subtitle?: string; thumb?: string; tracks: YtItem[] }>(/^MPRE|^OLAK/.test(id) ? 'album' : 'playlist', id);
    return { title: p.title, subtitle: p.subtitle, artworkUrl: p.thumb, tracks: (p.tracks || []).filter(isPlayable).map(toTrack) };
  },
  library: async () => toSections(await engine.call<YtSection[]>('library')),
  related: async (id) => (await engine.call<YtItem[]>('related', id)).filter(isPlayable).map(toTrack),
  resolveAudio: async (id): Promise<ResolvedAudio> => ({ file: (await downloadTrack(id)).file }),
};

export const youtubeAccount = {
  isSignedIn: () => engine.call<boolean>('isSignedIn'),
  signInWithCookie: (raw: string) => engine.call('signInWithCookie', raw),
  signOut: () => engine.call('signOut'),
};
