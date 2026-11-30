// Liked tracks (heart in the player): remembered on the phone and sent to YouTube Music when signed in.
import { useEffect, useState } from 'react';

import { engine } from '../engine/engine';
import { jsonFile } from './jsonFile';

const store = jsonFile<Record<string, true>>('likes.json', {});
export function toggleLike(id: string) {
  const cur = { ...store.get() };
  const like = !cur[id];
  if (like) cur[id] = true; else delete cur[id];
  store.set(cur, true);
  engine.call('rate', id, like).catch(() => {});
}
export function useLiked(id?: string) {
  const [v, setV] = useState(store.get);
  useEffect(() => store.subscribe(setV), []);
  return !!(id && v[id]);
}
