// Long press on a track: add it to a playlist on the phone (or remove it from the one it's in).

import type { Track } from '../sources/MusicSource';
import { createLocal } from '../store/local';
import { promptText } from './dialogs';

export function newPlaylistPrompt(onCreated?: (id: string) => void, first?: Track) {
  promptText('Nowa playlista', (name) => { const l = createLocal(name, first ? [first] : []); onCreated?.(l.id); }, 'Moja playlista', 'Nazwa playlisty', 'Utwórz');
}

