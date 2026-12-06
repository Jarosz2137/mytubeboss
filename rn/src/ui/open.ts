import { ActionSheetIOS, Alert, Platform } from 'react-native';

import { engine } from '../engine/engine';
import * as player from '../player/player';
import { isPlayableKind, type Track } from '../sources/MusicSource';
import { nav } from './nav';

/** Tap on any item: songs play with the playable items around them as the queue; collections open. */
export function openItem(t: Track, list: Track[]) {
  if (isPlayableKind(t.kind)) {
    const queue = list.filter((x) => isPlayableKind(x.kind));
    void player.playQueue(queue, Math.max(0, queue.findIndex((x) => x.id === t.id)));
  } else if (t.kind === 'artist') {
    nav.open({ type: 'artist', id: t.id, title: t.title });
  } else if (t.kind === 'playlist' || t.kind === 'album' || t.id.startsWith('local:')) {
    nav.open({ type: 'collection', id: t.id, title: t.title });
  }
}

/** Every artist credited on a track: page ids from the source, else names split from the artist line. */
export function artistsOf(t: Track): { name: string; id?: string }[] {
  // The artist line is the full credit ("Koza i Kuba Więcek", "A, B & C", "A x B feat. C"); the source's
  // artist list can miss names without a link, so split the line and take ids from the list by name.
  const linked = t.artists || [];
  const names = (t.artist || '').split(/\s*(?:,|&|•|\s+i\s+|\s+x\s+|\s+feat\.?\s+|\s+ft\.?\s+|\s+and\s+)\s*/i).map((x) => x.trim()).filter(Boolean);
  const out: { name: string; id?: string }[] = [];
  const seen = new Set<string>();
  const add = (name: string, id?: string) => { const k = name.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push({ name, id }); } };
  for (const n of names) add(n, linked.find((a) => a.name.toLowerCase() === n.toLowerCase())?.id);
  for (const a of linked) add(a.name, a.id);
  if (out.length === 1 && !out[0].id && t.artistId) out[0].id = t.artistId;
  return out;
}

async function goArtist(a: { name: string; id?: string }) {
  try {
    const id = a.id || (await engine.call<{ id: string } | null>('findArtist', a.name))?.id;
    if (id) nav.open({ type: 'artist', id, title: a.name });
    else Alert.alert('Nie znaleziono wykonawcy', a.name);
  } catch (e: any) { Alert.alert('Nie udało się otworzyć wykonawcy', e?.message || String(e)); }
}

/** Tap on the artist line: one artist opens at once, several get a picker first. */
export function openArtistOf(t: Track, before?: () => void) {
  const list = artistsOf(t);
  if (!list.length) return;
  const go = (a: { name: string; id?: string }) => { before?.(); void goArtist(a); };
  if (list.length === 1) { go(list[0]); return; }
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Który wykonawca?', options: [...list.map((a) => a.name), 'Anuluj'], cancelButtonIndex: list.length, userInterfaceStyle: 'dark' },
      (i) => { if (i < list.length) go(list[i]); },
    );
  } else {
    Alert.alert('Który wykonawca?', undefined, [...list.slice(0, 2).map((a) => ({ text: a.name, onPress: () => go(a) })), { text: 'Anuluj', style: 'cancel' as const }]);
  }
}
