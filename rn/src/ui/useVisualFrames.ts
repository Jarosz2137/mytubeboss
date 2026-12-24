// The frame loop of the wave and the scene. Reanimated runs every frame callback of the app from one loop: one
// callback that throws ends that loop, and it isn't started again while any callback is still registered, so the
// wave and the scene stood empty until the player was closed. Here a throw is caught and written to the log, and a
// loop that stands still is started again.
import { useEffect, useState } from 'react';
import { runOnJS, useFrameCallback, useSharedValue } from 'react-native-reanimated';

import { loopOn } from '../store/prof';
import { record } from '../store/log';
import { useActive } from './useActive';

const all = new Set<{ setActive: (on: boolean) => void }>();
/** All off, then on: only an empty registry lets Reanimated start a new loop. */
function restart() { for (const f of all) f.setActive(false); for (const f of all) f.setActive(true); }
const said = new Map<string, number>();
const failed = (name: string, why: string) => {
  if (Date.now() - (said.get(name) || 0) < 10000) return;
  said.set(name, Date.now());
  record(`[visual] ${name} threw: ${why}`, true);
};

export function useVisualFrames(name: string, draw: (timestamp: number) => void) {
  const active = useActive();
  const ticks = useSharedValue(0);
  const [, again] = useState(0);
  const frames = useFrameCallback((f) => {
    'worklet';
    ticks.value += 1;
    try { draw(f.timestamp); } catch (e: any) { runOnJS(failed)(name, String(e?.message || e)); }
  }, false);
  useEffect(() => loopOn(`${name}.frameCallback`), [name]);
  useEffect(() => {
    frames.setActive(active);
    if (!active) return;
    all.add(frames);
    let was = ticks.value, first = true, tries = 0;
    const t = setInterval(() => {
      const now = ticks.value;
      if (first) { first = false; record(`[visual] ${name}: ${now - was} frames in 1.5 s`); }
      if (now === was && tries < 5) { tries++; record(`[visual] ${name} stood still, loop started again (${all.size} callbacks)`, true); restart(); again((n) => n + 1); } // the render registers the callback anew
      was = now;
    }, 1500);
    return () => { clearInterval(t); all.delete(frames); };
  }, [active, frames, name, ticks]);
}
