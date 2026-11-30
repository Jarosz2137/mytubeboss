// Tiny navigation: three tabs plus a stack of opened collections on top of the current tab.
import { useEffect, useState } from 'react';

export type Tab = 'home' | 'search' | 'library';
export type Screen = { type: 'collection' | 'artist' | 'local' | 'downloads' | 'dripped' | 'dna' | 'diag'; id: string; title: string };

let state = { tab: 'home' as Tab, stack: [] as Screen[] };
const subs = new Set<() => void>();
const set = (s: typeof state) => { state = s; subs.forEach((f) => f()); };
export const nav = {
  tab: (tab: Tab) => set({ tab, stack: state.tab === tab ? [] : [] }),
  open: (sc: Screen) => set({ ...state, stack: [...state.stack, sc] }),
  back: () => set({ ...state, stack: state.stack.slice(0, -1) }),
};
export function useNav() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return state;
}
