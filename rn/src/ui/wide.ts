// The layout for a big window (the Mac app, later tablets): a menu on the left instead of the tab bar and a player bar
// over the whole width. Everything under WIDE points is the phone, exactly as it was.
import { Dimensions, Platform, useWindowDimensions } from 'react-native';

export const isMac = Platform.OS === 'ios' && !!(Platform as { isMacCatalyst?: boolean }).isMacCatalyst;
/** Where things are kept, in a sentence. */
export const HERE = isMac ? 'na Macu' : 'w telefonie';
export const WIDE = 900, SIDE = 232, BAR = 92;
/** From here on the player shows the lyrics, the song and the queue side by side. */
export const TRIO = 1180, MIDDLE = 560;
/** The window, and `area`: the width left for a page beside the menu. */
export function useArea() {
  const { width, height } = useWindowDimensions();
  const wide = width >= WIDE;
  return { wide, width, height, area: wide ? width - SIDE : width };
}
export const areaNow = () => { const w = Dimensions.get('window').width; return w >= WIDE ? w - SIDE : w; };
