// Teledysk settings: quality (or picked from how fast the net has been) and whether the clip fills the whole screen.
import { useSyncExternalStore } from 'react';

import { jsonFile } from './jsonFile';
import { deviceClass } from './quality';

export type ClipQuality = 'auto' | 360 | 480 | 720 | 1080;
export const QUALITIES: [ClipQuality, string][] = [['auto', 'Auto'], [360, '360p'], [720, '720p'], [1080, '1080p']];
type Prefs = { q: ClipQuality; fill: boolean; /** Mbit/s, a running average of our downloads */ net: number };
const store = jsonFile<Prefs>('clip.json', { q: 'auto', fill: true, net: 0 });
export const clipPrefs = store.get;
export const setClipPrefs = (p: Partial<Prefs>) => store.set({ ...store.get(), ...p });
export const useClipPrefs = () => useSyncExternalStore(store.subscribe, store.get);

export function noteSpeed(bytes: number, ms: number) {
  if (bytes < 300000 || ms < 50) return;
  const now = bytes * 8 / 1000 / ms, p = store.get();
  store.set({ ...p, net: p.net ? p.net * .6 + now * .4 : now });
}
/** The tallest picture to ask for. A clip takes about 0.7 / 1.2 / 2.5 / 5 Mbit/s: asked for only with room to spare. */
export function clipHeight(q = store.get().q) {
  if (q !== 'auto') return q;
  const n = store.get().net, top = deviceClass() === 'low' ? 480 : 1080;
  return Math.min(top, !n ? 720 : n > 14 ? 1080 : n > 6 ? 720 : n > 2.5 ? 480 : 360);
}
