import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** True while the app is on screen. Frame callbacks and timers of the visuals stop without it: with the player
 *  left open they kept ticking in the pocket (12-14% CPU against 3% with it closed, log of 23.12). */
export function useActive() {
  const [on, setOn] = useState(AppState.currentState === 'active');
  useEffect(() => { setOn(AppState.currentState === 'active'); const s = AppState.addEventListener('change', (st) => setOn(st === 'active')); return () => s.remove(); }, []);
  return on;
}
