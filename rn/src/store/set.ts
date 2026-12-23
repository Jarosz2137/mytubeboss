// "Ułóż mi seta": puts what is left in the queue in an order that goes somewhere (warm-up to mayhem, waves, …)
// and flows (neighbours of similar tempo, so the transitions can go beat on beat). Every track has to be on the
// phone and analysed first; that happens one by one while the current one plays.
import { useSyncExternalStore } from 'react';

import { downloadTrack, keepDownloading } from '../engine/download';
import * as player from '../player/player';
import { analyse, beatInfo, energyOf } from './beat';
import { noteDownload } from './downloads';
import { getFx, toggleSaved } from './fx';
import { record } from './log';

export type Shape = 'rise' | 'waves' | 'fire' | 'calm';
export const SHAPES: [Shape, string][] = [['rise', 'Od rozgrzewki do rozpierdolu'], ['waves', 'Falami: ogień i oddech'], ['fire', 'Ogień na start i na koniec'], ['calm', 'Na wyciszenie']];
/** Wanted energy 0..1 at a place 0..1 of the set. */
const CURVE: Record<Shape, (x: number) => number> = {
  rise: (x) => x, calm: (x) => 1 - x, fire: (x) => Math.abs(2 * x - 1),
  waves: (x) => .5 - .5 * Math.cos(x * Math.PI * 2 * 2.5 + .6),
};

export type Item = { id: string; bpm: number | null; energy: number | null };
/** How far apart two tempos are, 0 = the same; half and double time count as the same. */
const apart = (a: number | null, b: number | null) => (!a || !b ? .09 : Math.min(...[1, 2, .5].map((k) => Math.abs(b * k / a - 1))));

export async function arrange(items: Item[], shape: Shape, first?: { bpm: number | null }): Promise<string[]> {
  const n = items.length;
  if (n < 2) return items.map((x) => x.id);
  const rank = (v: (number | null)[]) => {
    const s = v.filter((x): x is number => x != null).sort((a, b) => a - b);
    return v.map((x) => (x == null || s.length < 2 ? .5 : (s.indexOf(x) + s.lastIndexOf(x)) / 2 / (s.length - 1)));
  };
  // 75..150: a track counted at half time isn't a slow one
  const fold = (b: number | null) => { if (!b) return null; while (b < 75) b *= 2; while (b >= 150) b /= 2; return b; };
  const rb = rank(items.map((x) => fold(x.bpm))), re = rank(items.map((x) => x.energy));
  const mixed = rank(items.map((_, i) => re[i] * .65 + rb[i] * .35));
  const wantRaw = items.map((_, i) => CURVE[shape](n > 1 ? i / (n - 1) : 0)), want = rank(wantRaw);
  const place = (i: number, pos: number) => (mixed[i] - want[pos]) ** 2 * 6;
  const join = (a: number, b: number) => { const d = apart(items[a].bpm, items[b].bpm); return d < .06 ? d * 2 : .35 + Math.min(.5, d) * .8; };
  const head = (i: number) => { const d = first ? apart(first.bpm, items[i].bpm) : 0; return d < .06 ? 0 : .3; };
  // Start in the order of the wanted energy, then swap and move tracks as long as it gets better.
  const byWant = want.map((w, p) => [w, p]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const byEnergy = mixed.map((e, i) => [e, i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  let o = new Array<number>(n);
  byWant.forEach((p, k) => { o[p] = byEnergy[k]; });
  const cost = (q: number[]) => { let c = head(q[0]); for (let p = 0; p < n; p++) { c += place(q[p], p); if (p) c += join(q[p - 1], q[p]); } return c; };
  let c = cost(o);
  for (let round = 0, better = true; better && round < 30; round++) {
    better = false;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      if (!b && a % 4 === 0) await new Promise((r) => setTimeout(r, 0)); // in small bites: the screen stays alive
      if (a === b) continue;
      const moved = o.slice(); moved.splice(b, 0, moved.splice(a, 1)[0]);
      const swapped = o.slice(); [swapped[a], swapped[b]] = [swapped[b], swapped[a]];
      for (const q of [moved, swapped]) { const x = cost(q); if (x < c - 1e-6) { o = q; c = x; better = true; } }
    }
  }
  return o.map((i) => items[i].id);
}

type Work = { done: number; total: number } | null;
let work: Work = null, run = 0, note = '';
const subs = new Set<() => void>();
const show = (w: Work, n = '') => { work = w; note = n; subs.forEach((f) => f()); };
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useSetWork = () => useSyncExternalStore(sub, () => work);
export const useSetNote = () => useSyncExternalStore(sub, () => note);
export const cancelSet = () => { run++; show(null); };

const MAX = 40; // tracks at once: about 100 MB, a third of what the phone keeps
export async function makeSet(shape: Shape) {
  const me = ++run;
  show({ done: 0, total: 0 });
  const rest = () => { const s = player.getState(); return s.queue.slice(s.index + 1); };
  if (rest().length < 5) await player.extendRadio(true);
  const tracks = rest().slice(0, MAX);
  if (me !== run) return;
  if (tracks.length < 3) { show(null, 'Za mało numerów w kolejce'); return; }
  let done = 0, failed = 0;
  show({ done, total: tracks.length });
  for (const t of tracks) {
    if (energyOf(t.id) == null) {
      keepDownloading.add(t.id);
      try {
        const d = await downloadTrack(t.id);
        if (me !== run) return;
        noteDownload(t, d.file, player.getState().queue.slice(Math.max(0, player.getState().index - 1), player.getState().index + 3).map((x) => x.id));
        await analyse(t.id);
      } catch { failed++; } finally { keepDownloading.delete(t.id); }
      if (me !== run) return;
    }
    show({ done: ++done, total: tracks.length });
  }
  // The queue may have moved on meanwhile: only what is still ahead is arranged, the rest keeps its place after it.
  const ahead = new Set(rest().map((t) => t.id));
  const items = tracks.filter((t) => ahead.has(t.id)).map((t) => ({ id: t.id, bpm: beatInfo(t.id)?.bpm ?? null, energy: energyOf(t.id) }));
  const order = await arrange(items, shape, { bpm: beatInfo(player.current()?.id)?.bpm ?? null });
  player.reorderRest(order);
  if (!getFx().cross) toggleSaved('cross');
  record(`[set] ${shape}: ${order.map((id) => { const b = beatInfo(id)?.bpm, e = energyOf(id); return `${b ? Math.round(b) : '?'}/${e == null ? '?' : Math.round(e * 100)}`; }).join(' ')}${failed ? `, ${failed} failed` : ''}`);
  show(null, failed ? `Gotowe, ${failed} nie dało się sprawdzić` : 'Set ułożony');
  setTimeout(() => { if (me === run) show(null); }, 5000);
}
