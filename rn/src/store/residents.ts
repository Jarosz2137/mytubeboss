// The residents on this phone, from files put in by hand (Ustawienia, test channel). None are written in the code:
// the public version will get the list from the server.
import { File } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { nameKey, readResident, residentIn, type Resident } from '../lib/resident';
import { jsonFile } from './jsonFile';

const store = jsonFile<Resident[]>('residents.json', []);
const sub = (f: () => void) => store.subscribe(f);
export const useResidents = () => useSyncExternalStore(sub, store.get);
export const useResident = (artist: string | undefined) => residentIn(artist, useResidents());
/** The song whose cover was put away with a tap, to see only the background; the next song has its cover again. */
let bareId = '';
const bareSubs = new Set<() => void>();
const bareSub = (f: () => void) => { bareSubs.add(f); return () => { bareSubs.delete(f); }; };
export const useBare = (id: string) => useSyncExternalStore(bareSub, () => !!id && bareId === id);
export function toggleBare(id: string) { bareId = bareId === id ? '' : id; bareSubs.forEach((f) => f()); }
export function removeResident(name: string) { store.set(store.get().filter((r) => nameKey(r.name) !== nameKey(name)), true); }
export async function addResident(): Promise<string> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json'] });
  if (picked.canceled || !picked.result) return '';
  const r = readResident(await picked.result.text());
  store.set([...store.get().filter((x) => nameKey(x.name) !== nameKey(r.name)), r], true);
  return `${r.name} ma teraz znaczek${r.image || r.look ? ' i swoją maskę' : ''}. Włącz jego numer.`;
}
