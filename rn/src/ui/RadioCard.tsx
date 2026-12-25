// Radio Dripring on Home: one tap and you are in the middle of what is on.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import * as player from '../player/player';
import { useHistory } from '../store/history';
import { RADIO_NEEDS, RADIO_TY, onNow, radioReady, tuneIn, useRadioStatus } from '../store/radio';
import { Cover, SectionTitle } from './bits';
import { Eq } from './Eq';
import { tap } from './haptics';
import { PlayIcon } from './icons';
import { C } from './theme';
import { useActive } from './useActive';
import { usePlayer } from './usePlayer';

export function RadioCard({ c1, c2 }: { c1?: string; c2?: string }) {
  const p = usePlayer((s) => ({ on: s.station === RADIO_TY, playing: s.playing, loading: s.loading, error: s.error, t: s.queue[s.index] }));
  const st = useRadioStatus(), have = radioReady(useHistory()), active = useActive();
  const [, tick] = useState(0);
  // What is on changes by itself: looked up twice a minute while Home is on the screen.
  useEffect(() => { if (!active || p.on) return; const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, [active, p.on]);
  const t = p.on ? p.t : onNow(), ready = have >= RADIO_NEEDS;
  const line = st.error || (!ready ? `Rusza po ${RADIO_NEEDS} posłuchanych numerach, masz ${have}.` : st.busy ? 'Układam program…' : t ? [t.title, t.artist].filter(Boolean).join(' · ') : 'Twoja muzyka i trochę nowości, bez wybierania.');
  return (
    <View>
      <SectionTitle c1={c1} c2={c2}>Radio Dripring</SectionTitle>
      <Pressable disabled={!ready || st.busy} accessibilityRole="button" accessibilityLabel={p.on && p.playing ? 'Pauza, Radio Ty' : 'Włącz Radio Ty'}
        onPress={() => { tap(true); if (p.on && !p.error) void player.toggle(); else void tuneIn(); }}
        style={({ pressed }) => ({ marginHorizontal: 16, borderRadius: 18, overflow: 'hidden', opacity: pressed ? .8 : ready ? 1 : .6 })}>
        <LinearGradient colors={['rgba(255,255,255,.13)', 'rgba(255,255,255,.04)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12 }}>
          {t ? <Cover uri={t.artworkUrl} size={64} radius={12} /> : <View style={{ width: 64, height: 64, borderRadius: 12, backgroundColor: 'rgba(255,255,255,.08)' }} />}
          <View style={{ flex: 1, gap: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              {ready && <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#ff3b4e' }} />}
              <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>{RADIO_TY}</Text>
            </View>
            <Text numberOfLines={2} style={{ color: st.error ? '#ffb0b8' : C.sub, fontSize: 13.5, lineHeight: 18 }}>{line}</Text>
          </View>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: ready ? '#fff' : 'rgba(255,255,255,.2)', alignItems: 'center', justifyContent: 'center' }}>
            {st.busy || (p.on && p.loading) ? <ActivityIndicator color="#000" /> : p.on && p.playing ? <Eq on color="#000" size={16} /> : <PlayIcon color="#000" size={20} />}
          </View>
        </LinearGradient>
      </Pressable>
    </View>
  );
}
