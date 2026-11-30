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
