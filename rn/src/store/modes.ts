// What the player's modes do, set in Ustawienia → Tryby. The player itself only turns them on and off.
import { useEffect, useState } from 'react';

import { jsonFile } from './jsonFile';

export type Modes = {
  over: { slow: number; spin: boolean; vinyl: boolean; hand: boolean; cross: boolean; beat: boolean; wall: boolean };
  /** dim: how dark, 0..0.8; timer: minutes of the sleep timer it starts (0 = none). */
  spanko: { dim: number; timer: number };
  /** auto: by whether the two tracks fit; fade: always together; cut: never. bars: how long together. */
  mix: { how: 'auto' | 'fade' | 'cut'; beats: 8 | 16 | 32 };
};
const DEFAULTS: Modes = {
  over: { slow: .4, spin: true, vinyl: true, hand: true, cross: true, beat: true, wall: false },
  spanko: { dim: .45, timer: 0 },
  mix: { how: 'auto', beats: 16 },
};
const store = jsonFile<Partial<Modes>>('modes.json', {});
const full = (): Modes => { const s = store.get(); return { over: { ...DEFAULTS.over, ...s.over }, spanko: { ...DEFAULTS.spanko, ...s.spanko }, mix: { ...DEFAULTS.mix, ...s.mix } }; };
export const getModes = full;
export function setMode<K extends keyof Modes>(k: K, patch: Partial<Modes[K]>) { store.set({ ...store.get(), [k]: { ...full()[k], ...patch } }); }
export function useModes() {
  const [v, setV] = useState(full);
  useEffect(() => store.subscribe(() => setV(full())), []);
  return v;
}
