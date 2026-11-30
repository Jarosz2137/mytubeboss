// Player state for components. With a selector a component re-renders only when what it reads
// changes (rows only care whether they are the playing one, not the position ticking twice a second).
import { useRef, useSyncExternalStore } from 'react';

import * as player from '../player/player';
import type { PlayerState } from '../player/player';

const shallowEq = (a: any, b: any) => {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.is(a[k], b[k]));
};

export function usePlayer(): PlayerState;
export function usePlayer<T>(select: (s: PlayerState) => T): T;
export function usePlayer<T>(select?: (s: PlayerState) => T) {
  const last = useRef<{ v: any } | null>(null);
  const get = () => {
    const s = player.getState();
    const v = select ? select(s) : s;
    if (last.current && shallowEq(last.current.v, v)) return last.current.v;
    last.current = { v };
    return v;
  };
  return useSyncExternalStore(player.subscribe, get);
}
