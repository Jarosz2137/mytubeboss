import { downloadTrack } from '../engine/download';
import { engine } from '../engine/engine';
import type { MusicSource, ResolvedAudio, Section, Track } from './MusicSource';

// Private build only: YouTube through the headless engine (rn/engine, yt.js + po.js).
// The public Dripring build ships without this file.

type YtItem = { type: string; id: string; title: string; subtitle?: string; duration?: number; thumb?: string; album?: { name?: string } };
type YtSection = { title: string; items: YtItem[] };

const PLAYABLE = new Set(['song', 'video', 'non_music_track']);
export const isPlayable = (x: YtItem) => PLAYABLE.has(x.type) && /^[\w-]{11}$/.test(x.id || '');

export const toTrack = (x: YtItem): Track => ({
  id: x.id,
  title: x.title,
  artist: x.subtitle || '',
  album: x.album?.name,
  durationSec: x.duration || undefined,
  artworkUrl: x.thumb || undefined,
  source: 'youtube',
});

// Sections keep albums/playlists too (as tracks with their id) so screens can open them;
// the player only accepts playable items.
const toSections = (list: YtSection[]): Section[] =>
  (list || []).map((s) => ({ title: s.title, items: (s.items || []).map(toTrack) })).filter((s) => s.items.length);

export const YouTubeSource: MusicSource = {
  id: 'youtube',
  search: async (q) => toSections(await engine.call<YtSection[]>('search', q)),
  home: async () => toSections((await engine.call<{ sections: YtSection[] }>('home')).sections),
  playlist: async (id) => (await engine.call<{ tracks: YtItem[] }>('playlist', id)).tracks.filter(isPlayable).map(toTrack),
  related: async (id) => (await engine.call<YtItem[]>('related', id)).filter(isPlayable).map(toTrack),
  resolveAudio: async (id): Promise<ResolvedAudio> => ({ file: (await downloadTrack(id)).file }),
};

export const youtubeAccount = {
  isSignedIn: () => engine.call<boolean>('isSignedIn'),
  signInWithCookie: (raw: string) => engine.call('signInWithCookie', raw),
  signOut: () => engine.call('signOut'),
};
