// Graphics quality. "Auto" reads the phone once (RAM, cores, fastest core, Android's media performance
// class) and picks a class; the user can force Wysoka / Średnia / Niska instead. The class is the
// ceiling for the render budget (src/store/frameRate.ts), which still steps down under load or heat:
//   high   - screen at its maximum (120 Hz), visualisations 60 fps, every effect
//   medium - screen 60 Hz, visualisations 60 fps, every effect
//   low    - screen 60 Hz, visualisations 30 fps, no ambient blobs behind the player
import { Platform } from 'react-native';
import { useEffect, useState } from 'react';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { jsonFile } from './jsonFile';
import { record } from './log';
import { setLowQuality } from './prof';

export type Quality = 'high' | 'medium' | 'low';
export type QualitySetting = 'auto' | Quality;
const store = jsonFile<{ q: QualitySetting }>('quality.json', { q: 'auto' });
const subs = new Set<() => void>();

function detect(): { cls: Quality; why: string } {
  try {
    const d = DripAudio.deviceInfo?.();
    if (!d) return { cls: Platform.OS === 'ios' ? 'high' : 'medium', why: 'no hardware info' };
    const desc = `${d.model}, ${d.ramGB.toFixed(1)} GB, ${d.cores} cores, ${d.maxGHz.toFixed(2)} GHz, perf class ${d.perfClass}`;
    let cls: Quality = 'medium';
    if (Platform.OS === 'ios') {
      // iPhones: RAM tells the generations apart (3 GB and less = old, 4-6 GB = iPhone 11-14, 8 GB = recent Pro).
      cls = d.ramGB < 3.5 ? 'low' : d.ramGB >= 7.5 ? 'high' : 'medium';
      return { cls, why: desc };
    }
    if (d.lowRam || d.ramGB < 4.5 || d.maxGHz < 2.0 || (d.ramGB < 6.5 && d.maxGHz < 2.4)) cls = 'low';
    else if (d.perfClass >= 33 || (d.ramGB >= 7.5 && d.maxGHz >= 3.0)) cls = 'high';
    return { cls, why: desc };
  } catch (e: any) { return { cls: 'medium', why: e?.message || 'error' }; }
}
const device = detect();
record(`[device] ${device.why} → ${device.cls}`, true);

export const deviceClass = () => device.cls;
export const qualitySetting = () => store.get().q;
/** The ceiling in force: the user's choice, or the detected class on Auto. */
export const quality = (): Quality => (store.get().q === 'auto' ? device.cls : (store.get().q as Quality));
export function setQuality(q: QualitySetting) {
  store.set({ q }, true);
  record(`[quality] ${q} → ${quality()}`, true);
  setLowQuality(quality() === 'low');
  subs.forEach((f) => f());
}
setLowQuality(quality() === 'low');
export const onQuality = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useQuality() {
  const [, force] = useState(0);
  useEffect(() => onQuality(() => force((n) => n + 1)), []);
  return { setting: qualitySetting(), effective: quality(), device: device.cls };
}
