// BEAT results per track (drop time, BPM, energy sections), computed in the engine with Boss's
// computeBeat right after the track is downloaded, kept on the phone.
import { useEffect, useState } from 'react';

import { Directory, File, Paths } from 'expo-file-system';

import { b64ToBytes, bytesToB64 } from '../engine/base64';
import { engine } from '../engine/engine';
import * as player from '../player/player';
import { jsonFile } from './jsonFile';
import { profJob } from './prof';

export type BeatInfo = { drop: number | null; bpm: number | null; structure: { duration: number; sections: { kind: string; start: number; end: number }[] } | null };
const store = jsonFile<Record<string, BeatInfo>>('beat.json', {});
const busy = new Set<string>();
export const beatInfo = (id?: string) => (id ? store.get()[id] : undefined);
export function useBeat(id?: string) {
  const [v, setV] = useState(store.get);
  useEffect(() => store.subscribe(setV), []);
  return id ? v[id] : undefined;
}
export async function analyse(id: string) {
  if (store.get()[id] || busy.has(id)) return;
  busy.add(id);
  const done = profJob('beat.analysis');
  try {
    let full = await engine.call<(BeatInfo & { env?: string; bands?: string[] }) | null>('analyse', id);
    if (!full) {
      // Played from the phone: send the file to the engine once (in pieces, spaced out), then analyse.
      if (!(await feedFile(id))) return;
      full = await engine.call<(BeatInfo & { env?: string; bands?: string[] }) | null>('analyse', id);
    }
    if (full) {
      const { env, bands, ...r } = full;
      if (env && bands) saveCurves(id, env, bands);
      const all = { ...store.get(), [id]: r };
      const keys = Object.keys(all);
      if (keys.length > 400) keys.slice(0, keys.length - 400).forEach((k) => delete all[k]);
      store.set(all);
    }
  } catch (e: any) { console.warn('[beat] analysis', id, e?.message); } finally { busy.delete(id); done(); }
}
async function feedFile(id: string) {
  let f: File | null = null;
  for (const ext of ['m4a', 'webm']) { const x = new File(Paths.cache, `audio-${id}.${ext}`); if (x.exists) { f = x; break; } }
  if (!f) return false;
  const bytes = await f.bytes();
  const CH = 256 * 1024, total = Math.ceil(bytes.length / CH), mime = f.uri.endsWith('webm') ? 'audio/webm' : 'audio/mp4';
  for (let i = 0; i < total; i++) {
    if (player.current()?.id !== id) return false;          // skipped meanwhile: not worth it
    await engine.call('feedBytes', id, i, total, mime, bytesToB64(bytes.subarray(i * CH, (i + 1) * CH)));
    await new Promise((r) => setTimeout(r, 30));            // keep the UI smooth
  }
  return true;
}

// Analyse the current track once it is loaded (only if its bytes are still in the engine).
let last = '';
player.subscribe((s) => {
  const t = s.queue[s.index];
  if (!t || s.loading || t.id === last) return;
  last = t.id;
  setTimeout(() => { if (player.current()?.id === t.id) void analyse(t.id); }, 2500);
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
const dir = new Directory(Paths.document, 'beat');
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
