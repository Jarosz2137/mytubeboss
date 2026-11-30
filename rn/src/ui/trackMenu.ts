// Long press on a track: add it to a playlist on the phone (or remove it from the one it's in).
import { Alert } from 'react-native';

import type { Track } from '../sources/MusicSource';
import { createLocal } from '../store/local';

export function newPlaylistPrompt(onCreated?: (id: string) => void, first?: Track) {
  Alert.prompt('Nowa playlista', 'Nazwa playlisty', [
    { text: 'Anuluj', style: 'cancel' },
    { text: 'Utwórz', onPress: (name?: string) => { const l = createLocal(name || 'Moja playlista', first ? [first] : []); onCreated?.(l.id); } },
  ], 'plain-text', 'Moja playlista');
}

