import { useCallback, useEffect, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import type { Section } from '../sources/MusicSource';
import { youtubeHome } from '../sources/YouTubeSource';
import { usePins } from '../store/pins';
import { ErrorNote, Loading } from './bits';
import { FeedSection, QuickPicks } from './Shelves';
import { usePalette } from './colors';
import { Emblem } from './Emblem';
import { Eq } from './Eq';
import { Wordmark } from './Wordmark';
import { C, sh } from './theme';
import { usePlayer } from './usePlayer';
import { countRender } from '../store/prof';


const mixHex = (a: string, b: string, k: number) => {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((x >> s) & 255) * k + ((y >> s) & 255) * (1 - k));
  return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join('');
};

const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Nocna zmiana' : h < 12 ? 'Dzień dobry' : h < 18 ? 'Siema' : 'Dobry wieczór'; };

export function Home({ ready, onLoaded, active = true }: { ready: boolean; onLoaded?: () => void; active?: boolean }) {
  const [sections, setSections] = useState<Section[] | null>(null);
  const [chips, setChips] = useState<string[]>([]);
  const [chip, setChip] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const pins = usePins();
  const load = useCallback(async () => {
    setErr('');
    try {
      const r = await youtubeHome(chip);
      setSections(r.sections); onLoaded?.();
      if (r.chips.length) setChips((c) => (c.length ? c : r.chips));
    } catch (e: any) { setErr(e?.message || String(e)); onLoaded?.(); }
  }, [chip]);
  useEffect(() => { if (ready) void load(); }, [ready, load]);
  countRender('Home');
  const p = usePlayer((s) => ({ t: s.queue[s.index], playing: s.playing }));
  const pal = usePalette(p.t?.artworkUrl);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 160 }} refreshControl={<RefreshControl tintColor={C.accent} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <LinearGradient colors={[mixHex(pal?.c2 || '#3a1450', '#0d0820', .28), 'rgba(13,8,32,0)']}
        style={{ paddingTop: 18, paddingHorizontal: 20, paddingBottom: 22, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, marginBottom: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flexShrink: 1, gap: 6 }}>
            <Text style={{ color: 'rgba(255,255,255,.75)', fontSize: 15, fontWeight: '700', letterSpacing: .3 }}>{greeting()}</Text>
            <Wordmark size={36} />
          </View>
          <View style={{ marginRight: -6 }}><Emblem size={112} c1={pal?.c1} c2={pal?.c2} c3={pal?.c3} beat={active && p.playing} /></View>
        </View>
        {!!p.t && (
          <View style={{ marginTop: 14, alignSelf: 'flex-start', maxWidth: '86%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(255,255,255,.07)', borderWidth: .5, borderColor: 'rgba(255,255,255,.12)' }}>
            <Eq on={p.playing} color={pal?.accent || C.accent} size={12} />
            <Text style={{ color: 'rgba(255,255,255,.75)', fontSize: 13, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>
              {p.t.title} · {p.t.artist}
            </Text>
          </View>
        )}
      </LinearGradient>
      {chips.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 4 }} style={{ marginTop: 6, marginBottom: 4 }}>
          {[null, ...chips].map((c) => {
            const on = chip === c;
            return (
              <Pressable key={c || 'all'} onPress={() => { if (c !== chip) { setSections(null); setChip(on ? null : c); } }} accessibilityState={{ selected: on }}
                style={({ pressed }) => ({ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: .5, borderColor: on ? 'transparent' : 'rgba(255,255,255,.1)', backgroundColor: on ? '#fff' : 'rgba(255,255,255,.07)', transform: [{ scale: pressed ? .94 : 1 }], ...sh(pal?.c1 || C.c1, on ? .6 : 0, 9, 6) })}>
                <Text style={{ color: on ? '#0a0a0c' : C.text, fontSize: 14, fontWeight: '600' }}>{c || 'Wszystko'}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {!sections && !err && <Loading />}
      {!!err && <ErrorNote msg={err} onRetry={load} />}
      {!chip && pins.length > 0 && <QuickPicks s={{ title: 'Przypięte do szybkiego wyboru', items: pins }} c1={pal?.c1} c2={pal?.c2} />}
      {sections?.map((s, si) => <FeedSection key={s.title + si} s={s} c1={pal?.c1} c2={pal?.c2} />)}
    </ScrollView>
  );
}
