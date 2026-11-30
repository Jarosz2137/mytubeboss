// Tracks pinned to "Przypięte do szybkiego wyboru" on Home (Boss quickPins, max 24).
import { useEffect, useState } from 'react';

import type { Track } from '../sources/MusicSource';
import { jsonFile } from './jsonFile';

const store = jsonFile<Track[]>('pins.json', []);
export const isPinned = (id: string) => store.get().some((t) => t.id === id);
export function togglePin(t: Track) {
  const cur = store.get();
  store.set(cur.some((x) => x.id === t.id) ? cur.filter((x) => x.id !== t.id) : [t, ...cur].slice(0, 24), true);
}
export function usePins() {
  const [v, setV] = useState(store.get);
  useEffect(() => store.subscribe(setV), []);
  return v;
}
