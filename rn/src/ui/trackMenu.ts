// Long press on a track: add it to a playlist on the phone (or remove it from the one it's in).
import { ActionSheetIOS, Alert } from 'react-native';

import type { Track } from '../sources/MusicSource';
import { addToLocal, createLocal, localLists, removeFromLocal } from '../store/local';

export function newPlaylistPrompt(onCreated?: (id: string) => void, first?: Track) {
  Alert.prompt('Nowa playlista', 'Nazwa playlisty', [
    { text: 'Anuluj', style: 'cancel' },
    { text: 'Utwórz', onPress: (name?: string) => { const l = createLocal(name || 'Moja playlista', first ? [first] : []); onCreated?.(l.id); } },
  ], 'plain-text', 'Moja playlista');
}

export function trackMenu(t: Track, inList?: { id: string; index: number }) {
  const lists = localLists();
  const options = [...lists.map((l) => `Dodaj do: ${l.title}`), 'Nowa playlista z tym utworem', ...(inList ? ['Usuń z tej playlisty'] : []), 'Anuluj'];
  ActionSheetIOS.showActionSheetWithOptions({
    title: t.title, message: t.artist, options, cancelButtonIndex: options.length - 1,
    destructiveButtonIndex: inList ? options.length - 2 : undefined,
  }, (i) => {
    if (i < lists.length) addToLocal(lists[i].id, t);
    else if (i === lists.length) newPlaylistPrompt(undefined, t);
    else if (inList && i === lists.length + 1) removeFromLocal(inList.id, inList.index);
  });
}
