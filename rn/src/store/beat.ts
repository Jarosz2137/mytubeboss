// BEAT results per track (drop time, BPM, energy sections), computed in the engine with Boss's
// computeBeat right after the track is downloaded, kept on the phone.
import { useEffect, useState } from 'react';

import { engine } from '../engine/engine';
import * as player from '../player/player';
import { jsonFile } from './jsonFile';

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
  try {
    const r = await engine.call<BeatInfo | null>('analyse', id);
    if (r) {
      const all = { ...store.get(), [id]: r };
      const keys = Object.keys(all);
      if (keys.length > 400) keys.slice(0, keys.length - 400).forEach((k) => delete all[k]);
      store.set(all);
    }
  } catch { /* not decodable here; no drop for this track */ } finally { busy.delete(id); }
}
// Analyse the current track once it is loaded (only if its bytes are still in the engine).
let last = '';
player.subscribe((s) => {
  const t = s.queue[s.index];
  if (!t || s.loading || t.id === last) return;
  last = t.id;
  setTimeout(() => { if (player.current()?.id === t.id) void analyse(t.id); }, 1500);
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
