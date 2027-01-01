// The Mac's menu and keyboard: the native side (scripts/mac/prepare.rb) says what was pressed as a `dripring://mac/<name>`
// address, because that needs no native module and so no new iPhone build.
import { useEffect, useRef } from 'react';
import { Linking } from 'react-native';

import { MINE, STATIONS } from '../lib/genres';
import * as player from '../player/player';
import { readHistory } from '../store/history';
import { RADIO_NEEDS, radioReady, tuneIn } from '../store/radio';
import { nav } from './nav';
import { isMac } from './wide';

export function useMacKeys(own: Record<string, () => void>) {
  const mine = useRef(own);
  mine.current = own;
  useEffect(() => {
    if (!isMac) return;
    const sub = Linking.addEventListener('url', ({ url }) => {
      const name = /^dripring:\/\/mac\/(\w+)/.exec(url)?.[1];
      if (!name) return;
      if (mine.current[name]) return mine.current[name]();
      const live = player.live(), { position, duration } = player.getState();
      if (name === 'space') void player.toggle();
      else if (name === 'next' && !live) void player.next();
      else if (name === 'previous' && !live) void player.previous();
      else if (name === 'forward' && !live) void player.seek(Math.min(duration, position + 10));
      else if (name === 'back' && !live) void player.seek(Math.max(0, position - 10));
      else if (name === 'radio') void tuneIn(radioReady(readHistory()) >= RADIO_NEEDS ? MINE : STATIONS[1].id);
      else if (name === 'beat') player.toggleBeat();
      else if (name === 'home' || name === 'search' || name === 'library') nav.tab(name);
      else if (name === 'settings') nav.open({ type: 'settings', id: 'settings', title: 'Ustawienia' });
    });
    return () => sub.remove();
  }, []);
}
