// The title on a resident's clean screen: spiked letters in chrome, red at the drop like the eyes and the clock.
import MaskedViewRaw from '@react-native-masked-view/masked-view';
import * as Font from 'expo-font';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ComponentType, type ReactElement, type ReactNode } from 'react';
import { Text, View } from 'react-native';

import { record } from '../store/log';
import { useAtDrop } from './Resident';

const MaskedView = MaskedViewRaw as unknown as ComponentType<{ style?: object; maskElement: ReactElement; children?: ReactNode }>;
export const SPIKED = 'MetalMania';
const CHROME = ['#ffffff', '#c6cedb', '#6f7889', '#eef2f8', '#9aa4b5'] as const, BLOOD = ['#ff8a8f', '#ff2530', '#8d0a12', '#ff3b45', '#c3121c'] as const;

/** The letters come with the app's update, not with the IPA, so they are loaded when first needed. */
export function useSpiked() {
  const [ok, setOk] = useState(() => Font.isLoaded(SPIKED));
  useEffect(() => {
    if (ok) return;
    let here = true;
    Font.loadAsync({ [SPIKED]: require('../../assets/fonts/MetalMania.ttf') }).then(() => { if (here) setOk(true); }, (e) => record(`[font] ${SPIKED}: ${e?.message || e}`, true));
    return () => { here = false; };
  }, [ok]);
  return ok;
}
export function ResidentTitle({ title, drop }: { title: string; drop: number | null }) {
  // No Ą Ć Ę Ś Ź Ż among these letters: one borrowed letter in the middle looks like a mistake, so such a title is plain.
  const up = title.toUpperCase(), spiked = useSpiked() && !/[ĄĆĘŚŹŻ]/.test(up), hot = useAtDrop(drop);
  return (
    <MaskedView style={{ height: 74 }} maskElement={
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.45} style={{ color: '#000', fontSize: 60, lineHeight: 72, letterSpacing: 1.5, paddingHorizontal: 6, textAlign: 'center', ...(spiked ? { fontFamily: SPIKED } : { fontWeight: '900' }) }}>{up}</Text>
      </View>}>
      <LinearGradient colors={hot ? BLOOD : CHROME} locations={[0, .36, .54, .66, 1]} style={{ flex: 1 }} />
    </MaskedView>
  );
}
