// Where each cover sits on the strip. Every song has a place (slot) that never changes while it is on screen, and
// only the strip moves past the middle. Before, the cover slid in and was then swapped for another, bigger one.
import type { Track } from '../sources/MusicSource';

export type Slots = { track: Track; index: number; slot: number; queue: Track[]; /** the song just left, when its neighbour in the queue is another one (a jump, a new queue) */ ghost: { slot: number; track: Track } | null };
export type Placed = { slot: number; track: Track; key: string };

/** The next state of the strip for this queue and index. */
export function place(was: Slots | null, queue: Track[], index: number, wraps: boolean): Slots | null {
  const track = queue[index];
  if (!track) return null;
  if (!was) return { track, index, slot: 0, queue, ghost: null };
  if (was.queue === queue && was.index === index) return was;
  // The same song, only the queue around it changed (shuffle, "play next"): it stays where it is.
  if (was.track.id === track.id) return { ...was, track, index, queue };
  const step = index - was.index;
  if (Math.abs(step) === 1 && queue[was.index]?.id === was.track.id) return { track, index, slot: was.slot + step, queue, ghost: null };
  const round = wraps && index === 0 && was.index === was.queue.length - 1;
  const dir = step > 0 || round || step === 0 || was.queue !== queue ? 1 : -1;
  return { track, index, slot: was.slot + dir, queue, ghost: { slot: was.slot, track: was.track } };
}

/** The covers to draw: two on each side, so a swipe always has the next one ready. */
export function covers(s: Slots, wraps: boolean): Placed[] {
  const out: Placed[] = [];
  for (let d = -2; d <= 2; d++) {
    const slot = s.slot + d, i = s.index + d;
    const track = s.ghost?.slot === slot ? s.ghost.track : s.queue[i] || (wraps && d > 0 && s.queue.length > 1 ? s.queue[i - s.queue.length] : undefined);
    if (track) out.push({ slot, track, key: `${slot}:${track.id}` });
  }
  return out;
}
