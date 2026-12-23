// Lyrics of a track (LRCLIB through the engine), looked up once per run; shared by the lyrics panel and the mixer.
import { engine } from '../engine/engine';
import type { Track } from '../sources/MusicSource';

export type Ly = { synced: boolean; lines: { t?: number; text: string }[]; source: string } | null;
const cache = new Map<string, Ly>();
const running = new Map<string, Promise<Ly>>();
/** undefined = not looked up yet, null = there are none. */
export const lyricsOf = (id: string) => cache.get(id);
export function loadLyrics(t: Track): Promise<Ly> {
  if (cache.has(t.id)) return Promise.resolve(cache.get(t.id) as Ly);
  const now = running.get(t.id);
  if (now) return now;
  const p = engine.call<Ly>('lyrics', { id: t.id, title: t.title, subtitle: t.artist, duration: t.durationSec || 0 })
    .then((r) => { cache.set(t.id, r); while (cache.size > 100) cache.delete(cache.keys().next().value as string); return r; })
    .finally(() => { running.delete(t.id); });
  running.set(t.id, p);
  return p;
}
/** When the singing stops (s), from the last timed line; 0 = unknown. */
export function singingEnds(ly: Ly | undefined) {
  if (!ly?.synced) return 0;
  for (let i = ly.lines.length - 1; i >= 0; i--) {
    const l = ly.lines[i];
    if (!l.text?.trim() || l.t == null) continue;
    const guess = l.t + Math.min(6, 1 + l.text.trim().split(/\s+/).length * .45), after = ly.lines[i + 1]?.t;
    return after ? Math.min(after, guess) : guess; // an empty line after it says when it is over
  }
  return 0;
}
