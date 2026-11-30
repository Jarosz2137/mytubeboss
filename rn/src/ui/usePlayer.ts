import { useEffect, useState } from 'react';

import * as player from '../player/player';

export function usePlayer() {
  const [s, setS] = useState(player.getState());
  useEffect(() => player.subscribe(setS), []);
  return s;
}
