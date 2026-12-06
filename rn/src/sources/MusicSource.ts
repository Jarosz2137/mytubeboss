// One interface for every place music can come from (docs/NATIVE-PLAN.md, section 0).
// The player, visuals and UI only ever talk to a MusicSource, so YouTube (private build),
// Audius and the Dripring catalog can be swapped without touching them.

export type Track = {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  artworkUrl?: string;
  /** Which source this track belongs to, so the player asks the right one to resolve audio. */
  source: SourceId;
  /** What the item is: playable track or a collection to open. Defaults to 'song'. */
  kind?: ItemKind;
  /** Artist page id, when the source knows it. */
  artistId?: string;
  /** Every credited artist (feats included), with page ids when known. */
  artists?: { name: string; id?: string }[];
};

export type ItemKind = 'song' | 'video' | 'playlist' | 'album' | 'artist';
export const isPlayableKind = (k?: ItemKind) => !k || k === 'song' || k === 'video';

export type Section = {
  title: string;
  items: Track[];
  /** Boss home section style: quick picks, listen again, or a normal shelf. */
  kind?: 'quick' | 'again' | 'normal';
  strapline?: string;
};

export type ResolvedAudio = { file: string } | { url: string };

export type SourceId = 'youtube' | 'audius' | 'catalog';

export interface MusicSource {
  readonly id: SourceId;
  search(query: string): Promise<Section[]>;
  home(page?: number): Promise<Section[]>;
  playlist(id: string): Promise<{ title: string; subtitle?: string; artworkUrl?: string; tracks: Track[] }>;
  library?(): Promise<Section[]>;
  related(trackId: string): Promise<Track[]>;
  resolveAudio(trackId: string): Promise<ResolvedAudio>;
  resolveVideo?(trackId: string): Promise<{ hls: string }>;
}
