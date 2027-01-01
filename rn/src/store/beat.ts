// BEAT results per track (drop time, BPM, energy sections), computed in the engine with Boss's
// computeBeat right after the track is downloaded, kept on the phone.
import { useEffect, useState } from 'react';

import { Directory, File, Paths } from 'expo-file-system';

import { b64ToBytes } from '../engine/base64';
import { engine } from '../engine/engine';
import * as player from '../player/player';
import { dropOf } from '../lib/drop';
import { saidIn, slowedIn } from '../lib/genres';
import { tempoChanges, tempoOf } from '../lib/tempo';
import { jsonFile } from './jsonFile';
import { record } from './log';
import { profJob } from './prof';

export type BeatInfo = { drop: number | null; bpm: number | null; structure: { duration: number; sections: { kind: string; start: number; end: number }[] } | null; energy?: number; asked?: number;
  /** Set by hand: wins over every count. */ mine?: number; /** The song changes its tempo: which ones, in order. */ parts?: number[] | null; slowed?: boolean; fast?: boolean };
// v2: results from before 6.12 were computed on partly-read files; analysed again.
const store = jsonFile<Record<string, BeatInfo>>('beat2.json', {});
const busy = new Set<string>();
export const beatInfo = (id?: string) => (id ? store.get()[id] : undefined);
export function useBeat(id?: string) {
  const [v, setV] = useState(store.get);
  useEffect(() => store.subscribe(setV), []);
  return id ? v[id] : undefined;
}
export function useBeatStore() {
  const [v, setV] = useState(store.get);
  useEffect(() => store.subscribe(setV), []);
  return v;
}
export async function analyse(id: string) {
  // Curve files are pruned (80 newest) long before these results (400): without its curves a track fell
  // back to the live meter for good, so it's analysed again.
  if (busy.has(id) || (store.get()[id] && curves(id))) return;
  busy.add(id);
  const done = profJob('beat.analysis');
  try {
    // Engine analysis is gone with the WebView; the native analyser comes with the next IPA.
    const full = await engine.call<(BeatInfo & { env?: string; bands?: string[] }) | null>('analyse', id);
    if (full) {
      const { env, bands, ...r } = full;
      // Curves must cover the track (50 Hz): a partly-read file gave a few seconds of data and then
      // silence, so the visuals stood still. Such a result isn't kept (the live meter stands in).
      const covered = env ? (env.length * 3) / 4 / 50 : 0;
      const dur = player.getState().queue.find((t) => t.id === id)?.durationSec || (player.current()?.id === id ? player.getState().duration : 0);
      record(`[beat] ${id} ${covered.toFixed(0)}/${dur ? dur.toFixed(0) : '?'} s, drop ${r.drop ?? '-'}, native bpm ${r.bpm ? Math.round(r.bpm) : '-'}`);
      if (dur > 20 && covered < dur * .8) return;
      if (env && bands) saveCurves(id, env, bands);
      const all = { ...store.get(), [id]: withTempo({ ...r, energy: energyIn(curves(id)) ?? undefined, mine: store.get()[id]?.mine, slowed: isSlowed(id), fast: isFast(id) }, curves(id)) };
      const keys = Object.keys(all);
      if (keys.length > 400) keys.slice(0, keys.length - 400).forEach((k) => delete all[k]);
      store.set(all);
    }
  } catch (e: any) { console.warn('[beat] analysis', id, e?.message); } finally { busy.delete(id); done(); }
}
/** The tempo is found from the whole song (lib/tempo.ts); the native counter, which hears only the bass of 32 s, stays
 *  for songs where that finds nothing. It gave up often and took 140 for 111 and 155 for 77. `asked`: which version. */
const ASKED = 4; // 4: the drop is found here too (lib/drop.ts)
const isFast = (id: string) => { const t = player.getState().queue.find((x) => x.id === id)?.title; return (t && ['inicjald', 'hardbass', 'dnb'].includes(saidIn(t) || '')) || store.get()[id]?.fast || undefined; };
const isSlowed = (id: string) => slowedIn(player.getState().queue.find((t) => t.id === id)?.title || '') || store.get()[id]?.slowed || undefined;
function withTempo(b: BeatInfo, c: Curves | null): BeatInfo {
  if (!c) return b.mine ? { ...b, bpm: b.mine } : b;
  const parts = tempoChanges(c, b);
  let bpm = tempoOf(c, b) || b.bpm;
  // Two tempos over one song can add up to a third that is in neither.
  if (parts && !(bpm && parts.some((p) => Math.abs(p / bpm! - 1) < .03))) bpm = parts[0];
  return { ...b, bpm: b.mine || bpm, parts, drop: dropOf(c) ?? b.drop, asked: ASKED };
}
/** The tempo corrected by hand: twice, half or tapped. */
export function setTempo(id: string, bpm: number, tapped = false) {
  const b = store.get()[id];
  if (!b) return;
  const c = tapped ? curves(id) : null, mine = c ? tempoOf(c, { near: bpm })! : Math.round(bpm * 10) / 10;
  record(`[tempo] ${id} ${b.bpm ?? '-'} -> ${mine} by hand${tapped ? ` (tapped ${bpm.toFixed(1)})` : ''}`);
  store.set({ ...store.get(), [id]: { ...b, mine, bpm: mine } });
}
/** Songs analysed before this: the one asked for, or all whose curves are still on the phone. */
export function fillTempo(id: string) {
  const b = store.get()[id];
  if (!b || (b.asked === ASKED && b.fast === isFast(id))) return; // the title may be known only once it is played
  const c = curves(id);
  if (c) store.set({ ...store.get(), [id]: withTempo({ ...b, slowed: isSlowed(id), fast: isFast(id) }, c) });
}
let filling = false;
export async function fillTempos() {
  if (filling) return;
  filling = true;
  try { for (const id of Object.keys(store.get())) { const b = store.get()[id]; if (b && b.asked !== ASKED && hasCurves(id)) { fillTempo(id); await new Promise((r) => setTimeout(r, 220)); } } } finally { filling = false; }
}
/** How full a track is, 0..1: mean level of its bands (each scaled to its own loudest moments, so a wall of sound
 *  is high and a sparse ballad low) and how busy the bass is. An estimate, good for comparing tracks. */
function energyIn(c: Curves | null) {
  if (!c || !c.env.length) return null;
  let sum = 0, k = 0;
  for (const b of c.bands) for (let i = 0; i < b.length; i += 7) { sum += b[i]; k++; }
  let hits = 0;
  for (let i = 0; i < c.env.length; i += 3) hits += c.env[i];
  return k ? Math.round(((sum / k) * .8 + hits / Math.ceil(c.env.length / 3) * .2) / 255 * 1000) / 1000 : null;
}
/** null = not analysed yet (results from before 23.12 have no energy: taken from the curves while they exist). */
export function energyOf(id: string): number | null { const r = store.get()[id]; return r ? r.energy ?? energyIn(curves(id)) : null; }
// Analyse the current track once it is loaded (only if its bytes are still in the engine).
let last = '', beatWas = false, soon: ReturnType<typeof setTimeout> | undefined;
// Turning Beat on analyses the current track at once (if it wasn't yet).
player.subscribe((s) => {
  if (s.beat && !beatWas) { const t = s.queue[s.index]; if (t && !s.loading) void analyse(t.id); }
  beatWas = s.beat;
});
player.subscribe((s) => {
  const t = s.queue[s.index];
  if (!t || s.loading || t.id === last) return;
  last = t.id;
  setTimeout(() => fillTempo(t.id), 1500);
  clearTimeout(soon);
  // Beat on: right away. Beat off: a moment later (a skipped song costs nothing), because the Drop key and the
  // transitions need it too. Left to the transitions alone it came after 12 s, so the first song had no drop for 15 s.
  if (s.beat) void analyse(t.id);
  else soon = setTimeout(() => { if (player.current()?.id === t.id) void analyse(t.id); }, 800);
});
export const SECTION_LABEL: Record<string, string> = { intro: 'Spokojny początek', build: 'Narastanie', peak: 'Wysoka energia', break: 'Wyciszenie', outro: 'Spokojne zakończenie', steady: 'Stabilna energia' };
export const SECTION_COLOR: Record<string, string> = { intro: '#6b8298', build: '#e8ac69', peak: '#d8a0f4', break: '#5d9caa', outro: '#6b8298', steady: '#8c8d9f' };
export function sectionAt(b: BeatInfo | undefined, time: number) {
  return b?.structure?.sections.find((x) => time >= x.start && time < x.end) || null;
}
/** Boss motionAt: scene speed follows the energy section while Beat is on. */
export function motionAt(b: BeatInfo | undefined, time: number) {
  const s = sectionAt(b, time);
  return s ? ({ intro: .67, outro: .65, break: .55, build: 1.13, peak: 1.36, steady: 1 } as Record<string, number>)[s.kind] || 1 : 1;
}

// Per-track curves (50 Hz): bass-hit envelope + 8 bands, like Boss keeps for its frame loop.
export type Curves = { env: Uint8Array; bands: Uint8Array[] };
const dir = new Directory(Paths.document, 'beat2');
const hasCurves = (id: string) => { try { return new File(dir, `${id}.json`).exists; } catch { return false; } };
const mem = new Map<string, Curves>();
function saveCurves(id: string, env: string, bands: string[]) {
  mem.set(id, { env: b64ToBytes(env), bands: bands.map(b64ToBytes) });
  while (mem.size > 4) mem.delete(mem.keys().next().value as string);
  try {
    dir.create({ intermediates: true, idempotent: true });
    void Promise.resolve(new File(dir, `${id}.json`).write(JSON.stringify({ env, bands }))).catch(() => {});
    const files = dir.list().filter((f): f is File => f instanceof File);
    if (files.length > 80) files.sort((a, b) => (a.modificationTime || 0) - (b.modificationTime || 0)).slice(0, files.length - 80).forEach((f) => f.delete());
  } catch { /* */ }
}
export function curves(id?: string): Curves | null {
  if (!id) return null;
  const hit = mem.get(id);
  if (hit) return hit;
  try {
    const f = new File(dir, `${id}.json`);
    if (!f.exists) return null;
    const j = JSON.parse(f.textSync());
    const c = { env: b64ToBytes(j.env), bands: (j.bands as string[]).map(b64ToBytes) };
    mem.set(id, c);
    while (mem.size > 4) mem.delete(mem.keys().next().value as string);
    return c;
  } catch { return null; }
}
