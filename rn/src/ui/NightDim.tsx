// Spanko: one dark layer over everything (once over the app, once over the player, which is its own window).
import { View } from 'react-native';

import { useProf } from '../store/prof';

export function NightDim() {
  const { quiet } = useProf();
  return quiet ? <View pointerEvents="none" style={{ position: 'absolute', inset: 0, zIndex: 9999, backgroundColor: '#000', opacity: .45 }} /> : null;
}
