// Transitions: one track fades into the next with no silence between them. The player asks here when and how;
// the BEAT analysis tells where the music really starts and ends (without it: the file's own ends).
import * as player from '../player/player';
import { analyse, curves, type Curves } from './beat';
import { getFx, speedOf } from './fx';

/** Seconds where the sound starts and ends: first/last moment louder than a tenth of the track's usual level. */
export function soundEdges(c: Curves | null, duration: number) {
  const n = c ? Math.min(...c.bands.map((b) => b.length)) : 0;
  if (!c || n < 500) return { start: 0, end: duration };
  const e = (i: number) => { let v = 0; for (const b of c.bands) v += b[i]; return v; };
  let sum = 0, k = 0;
  for (let i = 0; i < n; i += 10) { sum += e(i); k++; }
  const gate = sum / k * .1;
  // Five frames in a row (0.1 s), so a click in the silence isn't the music.
  const loud = (i: number, d: number) => { for (let j = 0; j < 5; j++) if (!(e(i + j * d) > gate)) return false; return true; };
  let a = 0, b = n - 1;
  while (a < n - 5 && !loud(a, 1)) a++;
  while (b > 5 && !loud(b, -1)) b--;
  // Never cuts more than this off: a long quiet intro is part of the song.
  return { start: Math.max(0, Math.min(a / 50 - .05, 12)), end: Math.min(duration, Math.max(b / 50 + .1, duration - 25)) };
}

const tried = new Set<string>();
const learn = (id: string) => {
  if (tried.has(id) || curves(id)) return;
  tried.add(id);
  if (tried.size > 200) tried.clear();
  void analyse(id);
};

player.setMixer((cur, next, duration, position) => {
  if (!getFx().cross || duration < 45) return null;
  if (position > 12) { learn(cur.id); learn(next.id); }
  const speed = speedOf(getFx().slow) * player.getState().rate;
  const seconds = 6;
  const { end } = soundEdges(curves(cur.id), duration);
  const { start } = soundEdges(curves(next.id), next.durationSec || 0);
  return { at: end - seconds * speed, seconds, startAt: start, tempo: 1, glide: 0, swapBass: 1, speed };
});
