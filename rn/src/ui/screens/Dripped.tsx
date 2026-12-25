// Dripped: listening stats from the phone's own history (Boss WrappedView).
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { listens, mainArtist, songKey, streakOf } from '../../lib/listens';
import { against } from '../../lib/sound';
import * as player from '../../player/player';
import { useHistory } from '../../store/history';
import { BackBar } from '../BackBar';
import { BigTitle } from '../BigTitle';
import { C } from '../theme';
import { Chips, H2, HourBars, Kicker, RankRow, rowTrack } from './Stats';

export function Dripped() {
  const rows = useHistory();
  const h = useMemo(() => listens(rows), [rows]);
  const [range, setRange] = useState(30);
  const since = range ? Date.now() - range * 864e5 : 0;
  const list = h.filter((x) => x.at >= since);
  const totalMin = Math.round(list.reduce((a, x) => a + x.sec, 0) / 60);
  const change = against(h, range);
  const by = (key: (x: (typeof list)[0]) => string) => {
    const m = new Map<string, { n: number; sec: number; x: (typeof list)[0] }>();
    for (const x of list) { const k = key(x); if (!k) continue; const e = m.get(k) || { n: 0, sec: 0, x }; e.n += x.qualified ? 1 : 0; e.sec += x.sec; m.set(k, e); }
    return [...m.values()].filter((e) => e.n > 0).sort((a, b) => b.sec - a.sec);
  };
  const topTracks = by(songKey).sort((a, b) => b.n - a.n || b.sec - a.sec).slice(0, 5);
  const topArtists = by((x) => mainArtist(x.subtitle).toLocaleLowerCase()).slice(0, 5);
  const hours = new Array(24).fill(0); list.forEach((x) => { hours[new Date(x.at).getHours()] += x.sec; });
  const peak = hours.indexOf(Math.max(...hours));
  const streak = streakOf(h);
  const vibe = peak < 5 ? 'Nocny drip' : peak < 11 ? 'Poranny rozruch' : peak < 17 ? 'Dzienna zmiana' : peak < 22 ? 'Wieczorny cruise' : 'Nocny drip';
  const stat = (b: string, s: string) => (
    <View style={{ flex: 1, borderRadius: 18, padding: 14, backgroundColor: 'rgba(255,255,255,.05)', borderWidth: .5, borderColor: 'rgba(255,255,255,.08)', gap: 4 }}>
      <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800' }}>{b}</Text>
      <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 12, fontWeight: '600' }}>{s}</Text>
    </View>
  );
  const tracks = topTracks.map((t) => rowTrack(t.x));
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: 170 }}>
      <BackBar />
      <Kicker>DRIPPED</Kicker>
      <BigTitle>Twoje słuchanie</BigTitle>
      <View style={{ paddingHorizontal: 16 }}>
        <Text style={{ color: C.sub, fontSize: 12, lineHeight: 17, marginBottom: 8 }}>Odtworzenie liczy się po 30 sekundach słuchania. Statystyki zbierają się w nowej apce od tej wersji.</Text>
        <Chips items={[[7, '7 dni'], [30, '30 dni'], [365, 'Rok'], [0, 'Zawsze']]} value={range} onChange={setRange} />
        {!list.length ? <Text style={{ color: C.sub, fontSize: 14, lineHeight: 21, textAlign: 'center', padding: 20 }}>Jeszcze nic tu nie ma. Posłuchaj trochę muzyki, a statystyki zbudują się same.</Text> : (
          <>
            <View style={{ marginTop: 16, gap: 10 }}>
              <View style={{ borderRadius: 18, overflow: 'hidden' }}>
                <LinearGradient colors={['#8a2e4c', '#4b2a6e']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 14, gap: 4 }}>
                  <Text style={{ color: '#fff', fontSize: 44, fontWeight: '800', letterSpacing: -.9 }}>{totalMin.toLocaleString('pl-PL')}</Text>
                  <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 12, fontWeight: '600' }}>minut muzyki{change == null ? '' : change === 0 ? ` · tyle samo co poprzednie ${range} dni` : ` · ${Math.abs(change)}% ${change > 0 ? 'więcej' : 'mniej'} niż poprzednie ${range} dni`}</Text>
                </LinearGradient>
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {stat(String(list.filter((x) => x.qualified).length), 'odtworzeń')}
                {stat(String(streak), streak === 1 ? 'dzień z rzędu' : 'dni z rzędu')}
                {stat(`${String(peak).padStart(2, '0')}:00`, vibe)}
              </View>
            </View>
            <H2>Top utwory</H2>
            <View style={{ gap: 6 }}>
              {topTracks.map((e, i) => <RankRow key={e.x.id} rank={String(i + 1)} title={e.x.title} sub={e.x.subtitle} thumb={e.x.thumb} n={`${e.n}×`} onPress={() => void player.playQueue(tracks, i)} />)}
            </View>
            <H2>Top wykonawcy</H2>
            <View style={{ gap: 6 }}>
              {topArtists.map((e, i) => <RankRow key={i} round rank={String(i + 1)} title={mainArtist(e.x.subtitle)} sub={`${e.n}×`} thumb={e.x.thumb} n={`${Math.round(e.sec / 60)} min`} />)}
            </View>
            <H2>Kiedy słuchasz</H2>
            <HourBars hours={hours} peak={peak} />
          </>
        )}
      </View>
    </ScrollView>
  );
}
