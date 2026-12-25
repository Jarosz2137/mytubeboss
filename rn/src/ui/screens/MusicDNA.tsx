// Music DNA (Boss MusicDNAView): patterns from the phone's own listening history, no guessing.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, Text, View } from 'react-native';
import Svg, { Circle, G, Line } from 'react-native-svg';

import { buildMusicDNA } from '../../lib/musicDNA';
import { MINE, STATIONS, stationOf } from '../../lib/genres';
import { listens, mainArtist, noArtist } from '../../lib/listens';
import { PARTS, soundDNA, type Heard } from '../../lib/sound';
import * as player from '../../player/player';
import { beatInfo, energyOf, fillTempos, useBeatStore } from '../../store/beat';
import { OTHER, genreOfSong, learnGenres, tellGenre, unknownList, useGenres } from '../../store/genres';
import { useHistory } from '../../store/history';
import { BackBar } from '../BackBar';
import { BigTitle } from '../BigTitle';
import { C } from '../theme';
import { HourBars, Kicker, RankRow, rowTrack } from './Stats';

const DNA = '#c3a2ff';
const box = { backgroundColor: 'rgba(255,255,255,.035)', borderWidth: 1, borderColor: 'rgba(255,255,255,.09)', borderRadius: 16, padding: 15 } as const;
const H = ({ children }: { children: string }) => <Text style={{ color: '#fff', fontSize: 21, fontWeight: '700', letterSpacing: -.4, marginTop: 22, marginBottom: 12 }}>{children}</Text>;

const ASK_FROM = 15 * 60; // seconds: asked by hand only about artists that weigh something, the rest is "Inne"
/** Genres of what was listened to, by artist: learned from YouTube's genre playlists (store/genres.ts). */
function Genres({ rows, range }: { rows: readonly Heard[]; range: number }) {
  const g = useGenres(), [open, setOpen] = useState('');
  useEffect(() => { void learnGenres(); }, []);
  const s = useMemo(() => {
    const from = range ? Date.now() - range * 864e5 : 0, sec = new Map<string, number>(), unknown = new Map<string, number>();
    let all = 0, sure = 0;
    for (const r of listens(rows)) {
      if (r.at < from || !r.qualified) continue;
      all += r.sec;
      const id = genreOfSong(r.title, r.subtitle);
      if (id) { sure += r.sec; sec.set(id, (sec.get(id) || 0) + r.sec); }
      else if (!noArtist(r.subtitle)) { const a = mainArtist(r.subtitle); unknown.set(a, (unknown.get(a) || 0) + r.sec); }
    }
    // Of all the listening. What is not known counts as "Inne", at the end, whatever its size.
    const named = [...sec].filter(([id]) => id !== OTHER && stationOf(id)).sort((a, b) => b[1] - a[1]).slice(0, 7), pct = (v: number) => (all ? Math.round(100 * v / all) : 0);
    const rest = pct(all - named.reduce((n, [, v]) => n + v, 0));
    const list = [...named.map(([id, v]) => ({ id, name: stationOf(id)!.name, color: stationOf(id)!.c[0], pct: pct(v) })), { id: OTHER, name: 'Inne', color: '#8b8b96', pct: rest }].filter((x) => x.pct > 0);
    return { share: all ? Math.round(100 * sure / all) : 0, who: [...unknown].sort((a, b) => b[1] - a[1]).filter(([, v]) => v >= ASK_FROM).slice(0, 5), list,
      left: unknownList().count };
  }, [rows, range, g]); // eslint-disable-line react-hooks/exhaustive-deps
  return (<>
    <H>Twoje gatunki</H>
    <View style={[box, { gap: 12 }]}>
      {s.list.map((st) => (
        <View key={st.id} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: '#fff', fontWeight: '700' }}>{st.name}</Text><Text style={{ color: '#fff', fontWeight: '800' }}>{st.pct}%</Text></View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.08)' }}><View style={{ height: 6, borderRadius: 3, width: `${Math.max(2, st.pct)}%`, backgroundColor: st.color }} /></View>
        </View>
      ))}
      <Text style={{ color: C.dim, fontSize: 11.5, lineHeight: 16 }}>{g.busy ? (g.done < g.of ? `Uczę się gatunków, ${g.done} z ${g.of}…` : `Sprawdzam Twoich wykonawców, znam już ${s.share}% czasu słuchania…`) : s.list.length ? `Rozpoznane ${s.share}% czasu słuchania, reszta siedzi w „Inne”.` : 'Jeszcze nie rozpoznaję gatunków Twoich wykonawców.'}</Text>
      {!g.busy && s.left > 0 && (
        <Pressable onPress={() => { void Share.share({ message: unknownList().text }).catch(() => {}); }} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,.1)', opacity: pressed ? .7 : 1 })}>
          <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>Wyślij listę do rozpoznania ({s.left})</Text>
        </Pressable>
      )}
      {!g.busy && s.who.length > 0 && (
        <View style={{ borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,.1)', paddingTop: 12, gap: 2 }}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>Kogo nie znam</Text>
          <Text style={{ color: C.dim, fontSize: 11.5, marginBottom: 4 }}>Dotknij i powiedz, co gra. Zapamiętam na stałe.</Text>
          {s.who.map(([a, v]) => (
            <View key={a}>
              <Pressable onPress={() => setOpen(open === a ? '' : a)} accessibilityRole="button" accessibilityState={{ expanded: open === a }} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <Text numberOfLines={1} style={{ color: '#fff', fontSize: 15, flex: 1 }}>{a}</Text>
                <Text style={{ color: C.sub, fontSize: 13 }}>{Math.max(1, Math.round(v / 60))} min</Text>
              </Pressable>
              {open === a && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 }}>
                  {[...STATIONS.filter((x) => x.id !== MINE && x.id !== 'slowed').map((x) => [x.id, x.name]), [OTHER, 'Coś innego']].map(([id, name]) => (
                    <Pressable key={id} onPress={() => { tellGenre(a, id); setOpen(''); }} accessibilityRole="button" style={({ pressed }) => ({ paddingHorizontal: 13, minHeight: 36, justifyContent: 'center', borderRadius: 18, backgroundColor: pressed ? DNA : 'rgba(255,255,255,.1)' })}>
                      <Text style={{ color: '#fff', fontSize: 13.5, fontWeight: '600' }}>{name}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  </>);
}

/** Tempo and energy of what was listened to, measured by Beat. */
function SoundCode({ rows, range }: { rows: readonly Heard[]; range: number }) {
  const beats = useBeatStore();
  useEffect(() => { void fillTempos(); }, []);
  const s = useMemo(() => {
    const from = range ? Date.now() - range * 864e5 : 0;
    return soundDNA(listens(rows).filter((x) => x.at >= from), (id) => ({ bpm: beatInfo(id)?.bpm, en: energyOf(id) }));
  }, [rows, range, beats]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return null;
  const max = Math.max(...s.bins) || 1, top = s.bins.indexOf(max);
  const song = (label: string, x: Heard | null, n: string) => x && <RankRow key={label} rank="" rankColor={DNA} title={x.title} sub={label} thumb={x.thumb} n={n} onPress={() => void player.playQueue([rowTrack(x)], 0)} />;
  return (<>
    <H>Kod z dźwięku</H>
    <View style={[box, { gap: 14 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Text style={{ color: '#fff', fontSize: 40, fontWeight: '800', letterSpacing: -1 }}>{s.bpm}</Text>
        <Text style={{ color: C.sub, fontSize: 14, fontWeight: '700' }}>BPM, Twoje średnie tempo</Text>
      </View>
      <Text style={{ color: '#fff', fontSize: 15, lineHeight: 21 }}>{s.line}</Text>
      <View accessible accessibilityLabel={`Najwięcej słuchasz w tempie około ${80 + top * 10} BPM`}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 64 }}>
          {s.bins.map((v, i) => <View key={i} style={{ flex: 1, height: `${Math.max(4, 100 * v / max)}%`, borderRadius: 4, backgroundColor: i === top ? DNA : 'rgba(255,255,255,.2)' }} />)}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>{['75', '100', '125', '150', '175'].map((l) => <Text key={l} style={{ color: 'rgba(255,255,255,.55)', fontSize: 11 }}>{l}</Text>)}</View>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {s.parts.map((p, i) => (
          <View key={p.name} style={{ flex: 1, gap: 2, opacity: p.n >= 4 ? 1 : .4 }}>
            <Text style={{ color: '#fff', fontSize: 19, fontWeight: '800' }}>{p.n >= 4 ? p.bpm : '–'}</Text><Text style={{ color: C.sub, fontSize: 12 }}>{PARTS[i][0]}</Text>
          </View>
        ))}
      </View>
      <Text style={{ color: C.dim, fontSize: 11.5 }}>Z {s.known} numerów, którym Beat zmierzył tempo, na {s.songs} posłuchanych.</Text>
    </View>
    <View style={{ gap: 6, marginTop: 10 }}>
      {song('Najszybszy', s.fastest, `${Math.round(s.fastest?.bpm || 0)} BPM`)}
      {song('Najwięcej energii', s.loudest, '')}
      {song('Najspokojniejszy', s.calmest, '')}
    </View>
  </>);
}

export function MusicDNA() {
  const rows = useHistory();
  const [range, setRange] = useState(30);
  const d = buildMusicDNA(rows, range);
  const metrics: [string, number, string, string][] = [['Różnorodność', d.variety, 'Unikalne utwory / odtworzenia', '#c3a2ff'], ['Powroty', d.repeat, 'Czas kolejnych odsłuchów tych samych utworów', '#ffba78'], ['Nocny rytm', d.night, 'Czas sesji rozpoczętych między 22:00 a 06:00', '#75d9e3']];
  const desc = d.plays < 5 ? 'Potrzeba co najmniej 5 odsłuchów, aby opisać wzorzec.' : d.title === 'Powracający' ? 'Dużą część czasu poświęcasz kolejnym odsłuchom znanych utworów.' : d.title === 'Odkrywca' ? 'W tym okresie często wybierasz różne utwory.' : 'Łączysz powroty do muzyki z różnorodnymi wyborami.';
  const core = d.ranked.slice(0, 12).map(rowTrack);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: 170 }}>
      <BackBar />
      <Kicker color={DNA}>DRIPPED / MUSIC DNA</Kicker>
      <BigTitle c1={DNA}>Twój kod muzyczny.</BigTitle>
      <View style={{ paddingHorizontal: 16 }}>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
          {([[7, '7 dni'], [30, '30 dni'], [0, 'Całość']] as [number, string][]).map(([n, l]) => (
            <Pressable key={n} onPress={() => setRange(n)} accessibilityState={{ selected: range === n }}
              style={{ flex: 1, minHeight: 36, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center', borderColor: range === n ? '#a68bd5' : 'rgba(255,255,255,.1)', backgroundColor: range === n ? '#30253e' : 'transparent' }}>
              <Text style={{ color: range === n ? '#f5eaff' : C.sub, fontSize: 13, fontWeight: '700' }}>{l}</Text>
            </Pressable>
          ))}
        </View>
        {!d.plays ? (
          <View style={box}>
            <Text style={{ color: '#fff', fontWeight: '700', marginBottom: 6 }}>Twój profil dopiero powstaje.</Text>
            <Text style={{ color: C.sub, fontSize: 13, lineHeight: 19 }}>Posłuchaj kilku utworów przez co najmniej 30 sekund. DNA wykorzystuje zapisane odsłuchy, nie przypuszczenia.</Text>
          </View>
        ) : (
          <>
            <View style={{ borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: '#59476f' }}>
              <LinearGradient colors={['#30233f', '#191925']} locations={[0, .72]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: 20, paddingHorizontal: 17, paddingBottom: 14 }}>
                <Svg width={160} height={144} viewBox="0 0 180 144" style={{ position: 'absolute', right: -16, top: -2, opacity: .55 }}>
                  {Array.from({ length: 15 }, (_, i) => { const y = 9 + i * 9, x = 90 + 46 * Math.sin(i * .48), z = 180 - x; return <G key={i}><Line x1={x} y1={y} x2={z} y2={y} stroke="#b49aff" opacity={.22} /><Circle cx={x} cy={y} r={3.5} fill="#b49aff" /><Circle cx={z} cy={y} r={3} fill="#e1c4ff" opacity={.7} /></G>; })}
                </Svg>
                <View style={{ maxWidth: '76%', minHeight: 140 }}>
                  <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 1.4, color: DNA }}>SYGNATURA ODSŁUCHÓW</Text>
                  <Text style={{ color: '#fff', fontSize: 27, fontWeight: '800', letterSpacing: -1, marginTop: 9, marginBottom: 8 }}>{d.title}</Text>
                  <Text style={{ color: '#c6bbd1', fontSize: 13, lineHeight: 19 }}>{desc}</Text>
                </View>
                <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,.1)', paddingTop: 12, marginTop: 12 }}>
                  {([[d.unique, 'utworów'], [d.plays, 'odsłuchów'], [d.days, 'aktywnych dni']] as [number, string][]).map(([b, s]) => (
                    <View key={s} style={{ flex: 1, gap: 4 }}><Text style={{ color: '#fff', fontSize: 25, fontWeight: '800' }}>{b}</Text><Text style={{ color: '#c6bbd1', fontSize: 11 }}>{s}</Text></View>
                  ))}
                </View>
              </LinearGradient>
            </View>
            <Genres rows={rows} range={range} />
            <SoundCode rows={rows} range={range} />
            <H>Wzorce słuchania</H>
            <View style={[box, { gap: 14 }]}>
              {metrics.map(([label, val, note, color]) => (
                <View key={label} style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: '#fff', fontWeight: '700' }}>{label}</Text><Text style={{ color: '#fff', fontWeight: '800' }}>{val}%</Text></View>
                  <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.08)' }}><View style={{ height: 6, borderRadius: 3, width: `${val}%`, backgroundColor: color }} /></View>
                  <Text style={{ color: C.dim, fontSize: 11.5 }}>{note}</Text>
                </View>
              ))}
            </View>
            <H>Twój rytm dnia</H>
            <View style={[box, { gap: 10 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Text style={{ color: C.sub }}>Najwięcej czasu</Text><Text style={{ color: '#fff', fontSize: 22, fontWeight: '800' }}>{String(d.peak).padStart(2, '0')}:00</Text>
              </View>
              <HourBars hours={d.hours} peak={d.peak} c1={DNA} labels={['00:00', '06:00', '12:00', '18:00', '23:00']} />
              <Text style={{ color: C.dim, fontSize: 11.5 }}>Według godziny rozpoczęcia sesji.</Text>
            </View>
            {d.artists.length > 0 && (<>
              <H>Twoja orbita</H>
              <View style={[box, { gap: 10 }]}>
                {d.artists.map((x, i) => (
                  <View key={x.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Text style={{ color: DNA, fontWeight: '800', width: 24 }}>{String(i + 1).padStart(2, '0')}</Text>
                    <View style={{ flex: 1 }}><Text style={{ color: '#fff', fontWeight: '600' }} numberOfLines={1}>{x.name}</Text><Text style={{ color: C.dim, fontSize: 12 }}>{Math.round(x.sec / 60)} min</Text></View>
                    <Text style={{ color: '#fff', fontWeight: '800' }}>{x.share}%</Text>
                  </View>
                ))}
              </View>
            </>)}
            {d.ranked.length > 0 && (<>
              <H>Twój rdzeń</H>
              <View style={{ gap: 6 }}>
                {d.ranked.slice(0, 5).map((t, i) => <RankRow key={t.id} rankColor={DNA} rank={String(i + 1).padStart(2, '0')} title={t.title} sub={t.subtitle} thumb={t.thumb} n={`${t.plays}×`} onPress={() => void player.playQueue(core, i)} />)}
              </View>
            </>)}
          </>
        )}
        <Text style={{ color: C.dim, fontSize: 11.5, lineHeight: 17, marginTop: 18 }}>Dane lokalne z Dripped. Wzorce dotyczą wybranego okresu, nie określają osobowości. Odsłuch kwalifikowany po 30 sekundach.</Text>
      </View>
    </ScrollView>
  );
}
