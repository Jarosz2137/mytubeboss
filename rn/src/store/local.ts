// Playlists kept on the phone (no account needed), same shape as Boss's local.js.
import { useEffect, useState } from 'react';

import type { Track } from '../sources/MusicSource';
import { jsonFile } from './jsonFile';

export type LocalList = { id: string; title: string; tracks: Track[]; source?: string; createdAt: number };
const store = jsonFile<LocalList[]>('local_playlists.json', []);

const slim = (t: Track): Track => ({ id: t.id, title: t.title, artist: t.artist, durationSec: t.durationSec, artworkUrl: t.artworkUrl, source: t.source, kind: t.kind === 'video' ? 'video' : 'song' });
export const localLists = () => store.get();
export const getLocal = (id: string) => store.get().find((l) => l.id === id);
export const isLocalId = (id: string) => id.startsWith('local:');

export function createLocal(title: string, tracks: Track[] = [], source = '') {
  const l: LocalList = { id: 'local:' + Date.now().toString(36), title: title.trim() || 'Nowa playlista', tracks: tracks.map(slim), source, createdAt: Date.now() };
  store.set([l, ...store.get()], true);
  return l;
}
const update = (id: string, f: (l: LocalList) => LocalList) => store.set(store.get().map((l) => (l.id === id ? f(l) : l)), true);
export const addToLocal = (id: string, t: Track) => update(id, (l) => (l.tracks.some((x) => x.id === t.id) ? l : { ...l, tracks: [...l.tracks, slim(t)] }));
export const removeFromLocal = (id: string, index: number) => update(id, (l) => ({ ...l, tracks: l.tracks.filter((_, i) => i !== index) }));
export const renameLocal = (id: string, title: string) => update(id, (l) => ({ ...l, title: title.trim() || l.title }));
export const deleteLocal = (id: string) => store.set(store.get().filter((l) => l.id !== id), true);

export function useLocalLists() {
  const [v, setV] = useState(store.get);
  useEffect(() => store.subscribe(setV), []);
  return v;
}
