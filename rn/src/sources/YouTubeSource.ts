import type { MusicSource, ResolvedAudio, Section, Track } from './MusicSource';

// Private build only. Step 2 of the plan moves the existing yt.js + po.js into a hidden
// engine (BotGuard needs a browser environment) and wires these methods to it.
// The public Dripring build ships without this file.
const notYet = (what: string) => Promise.reject(new Error(`YouTubeSource.${what}: step 2`));

export const YouTubeSource: MusicSource = {
  id: 'youtube',
  search: (_q: string): Promise<Section[]> => notYet('search'),
  home: (_p?: number): Promise<Section[]> => notYet('home'),
  playlist: (_id: string): Promise<Track[]> => notYet('playlist'),
  related: (_id: string): Promise<Track[]> => notYet('related'),
  resolveAudio: (_id: string): Promise<ResolvedAudio> => notYet('resolveAudio'),
};
