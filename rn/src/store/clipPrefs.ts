// Teledysk settings: quality (or picked from how fast the net has been) and whether the clip fills the whole screen.
import { useSyncExternalStore } from 'react';

import { Platform } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { jsonFile } from './jsonFile';
import { record } from './log';
import { deviceClass } from './quality';

export type ClipQuality = 'auto' | 360 | 480 | 720 | 1080 | 1440;
// AV1: sharper than H.264 at the same size, and the only one YouTube serves above 1080p. iPhones decode it in hardware
// from the A17 Pro on (iPhone16,1 = 15 Pro); elsewhere it doesn't play.
const canAv1 = (() => { try { return Platform.OS === 'ios' && Number(/iPhone(\d+),/.exec(DripAudio.deviceInfo?.()?.model || '')?.[1] || 0) >= 16; } catch { return false; } })();
export const QUALITIES: [ClipQuality, string][] = [['auto', 'Auto'], [360, '360p'], [720, '720p'], [1080, '1080p'], ...(canAv1 ? [[1440, '1440p'] as [ClipQuality, string]] : [])];
type Prefs = { q: ClipQuality; fill: boolean; /** Mbit/s, a running average of our downloads */ net: number; /** it failed to play here once */ noAv1?: boolean };
const store = jsonFile<Prefs>('clip.json', { q: 'auto', fill: true, net: 0 });
export const clipPrefs = store.get;
export const setClipPrefs = (p: Partial<Prefs>) => store.set({ ...store.get(), ...p });
export const useClipPrefs = () => useSyncExternalStore(store.subscribe, store.get);

export const wantAv1 = () => canAv1 && !store.get().noAv1;
export function av1Failed(why: string) {
  record(`[video] AV1 does not play here (${why}): H.264 from now on`, true);
  setClipPrefs({ noAv1: true });
}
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
