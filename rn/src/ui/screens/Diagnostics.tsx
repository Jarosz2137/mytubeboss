// Power diagnostics screen: live CPU of the app, battery, heat, memory, and every session's averages
// (CPU %, battery % per hour while not charging, share of time in the background / playing).
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Share, Text, View } from 'react-native';

import { engine } from '../../engine/engine';
import { clearLogs, getLogs, incidentList } from '../../store/log';
import { EFFECTS, isOff, profStats, profReport, profToggle, restoreEffects, toggleEffect, useProf } from '../../store/prof';

import { summarize, useDiag } from '../../store/diag';
import { runJsProfile } from '../../store/jsprof';
import { onScreenLock, renderProfile, screenLock60, toggleScreenLock60 } from '../../store/frameRate';
import { BackBar } from '../BackBar';
import { BigTitle } from '../BigTitle';
import { C } from '../theme';

const THERMAL = ['normalna', 'podwyższona', 'wysoka', 'krytyczna'];
const box = { backgroundColor: 'rgba(255,255,255,.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,.08)', borderRadius: 16, padding: 14 } as const;

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={[box, { flex: 1, gap: 4 }]}>
      <Text style={{ color: C.sub, fontSize: 11 }}>{label}</Text>
      <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{value}</Text>
      {!!hint && <Text style={{ color: C.dim, fontSize: 11 }}>{hint}</Text>}
    </View>
  );
}

export function Diagnostics() {
  const { live, session, sessions } = useDiag();
  const prof = useProf();
  const [, bump] = useState(0);
  const [jsMsg, setJsMsg] = useState('');
  useEffect(() => onScreenLock(() => bump((n) => n + 1)), []);
  const btn = (label: string, onPress: () => void, on = false) => (
    <Pressable key={label} onPress={onPress} style={({ pressed }) => ({ paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, borderWidth: .5, borderColor: on ? '#fff' : 'rgba(255,255,255,.15)', backgroundColor: on ? 'rgba(255,255,255,.14)' : pressed ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.05)' })}>
      <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
  const shareLogs = async () => {
    const eng = await engine.call<string>('logs').catch(() => '');
    void Share.share({ message: getLogs(eng) });
  };
  const LEVEL = ['normalna', 'oszczędna (ciepło / tryb niskiego zużycia)', 'lżejsze efekty (wysoka temperatura)', 'bez sceny (krytyczna temperatura)'];
  const cur = summarize(session);
  const others = sessions.filter((s) => s.id !== session.id).reverse();
  const pct = (v: number) => `${v.toFixed(1)}%`;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: 170 }}>
      <BackBar />
      <BigTitle>Diagnostyka</BigTitle>
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        <Text style={{ color: C.sub, fontSize: 13, lineHeight: 19 }}>Pomiary robi sama apka co 30 s, także w tle, gdy gra muzyka. CPU to procesor procesu apki (100% = jeden rdzeń w pełni). Wszystko, łącznie z silnikiem YouTube, działa w tym jednym procesie i wlicza się tutaj.</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Stat label="CPU teraz" value={pct(live.cpuPct)} hint="ostatnie 2 s" />
          <Stat label="Bateria" value={live.battery >= 0 ? `${Math.round(live.battery * 100)}%` : '—'} hint={live.charging ? 'ładuje się' : live.lowPower ? 'tryb niskiego zużycia' : 'na baterii'} />
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Stat label="Temperatura" value={THERMAL[live.thermal] || '—'} />
          <Stat label="Pamięć" value={`${Math.round(live.mem)} MB`} hint={[live.js && `JS ${Math.round(live.js)}`, live.gfx && `grafika ${Math.round(live.gfx)}`, live.media && `audio ${Math.round(live.media)}`].filter(Boolean).join(' · ') || undefined} />
        </View>
        <Text style={{ color: '#fff', fontSize: 19, fontWeight: '700', marginTop: 14 }}>Ta sesja</Text>
        {cur ? (
          <View style={[box, { gap: 8 }]}>
            <Text style={{ color: '#fff', fontSize: 15 }}>Średnie CPU: <Text style={{ fontWeight: '800' }}>{pct(cur.cpuAvg)}</Text></Text>
            <Text style={{ color: '#fff', fontSize: 15 }}>Bateria: <Text style={{ fontWeight: '800' }}>{cur.drainPerHour != null ? `${cur.drainPerHour.toFixed(1)}% na godzinę` : `za mało danych (${Math.round(cur.measuredMin)} z 10 min bez ładowania)`}</Text></Text>
            <Text style={{ color: C.sub, fontSize: 13 }}>Czas {Math.round(cur.hours * 60)} min · w tle {Math.round(cur.bgShare * 100)}% · muzyka {Math.round(cur.playShare * 100)}% · max temp. {THERMAL[cur.maxThermal]}</Text>
          </View>
        ) : <Text style={{ color: C.sub }}>Pierwszy pomiar za chwilę (co 30 s).</Text>}
        {others.length > 0 && <Text style={{ color: '#fff', fontSize: 19, fontWeight: '700', marginTop: 14 }}>Poprzednie sesje</Text>}
        {others.map((s) => {
          const r = summarize(s);
          if (!r) return null;
          return (
            <View key={s.id} style={[box, { gap: 4 }]}>
              <Text style={{ color: C.sub, fontSize: 12 }}>{new Date(s.start).toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {Math.round(r.hours * 60)} min · w tle {Math.round(r.bgShare * 100)}%</Text>
              <Text style={{ color: '#fff', fontSize: 15 }}>CPU {pct(r.cpuAvg)} · bateria {r.drainPerHour != null ? `${r.drainPerHour.toFixed(1)}%/h` : '—'}</Text>
            </View>
          );
        })}
        <Text style={{ color: '#fff', fontSize: 19, fontWeight: '700', marginTop: 14 }}>Polityka energii</Text>
        <View style={[box, { gap: 4 }]}>
          <Text style={{ color: '#fff', fontSize: 15 }}>Poziom {prof.level}: {LEVEL[prof.level]}</Text>
          <Text style={{ color: C.sub, fontSize: 12 }}>Jak w Bossie: ciepło lub tryb niskiego zużycia od razu zmniejszają efekty, powrót po 60 s spokoju.</Text>
        </View>

        <Text style={{ color: '#fff', fontSize: 19, fontWeight: '700', marginTop: 14 }}>Profiler wydajności</Text>
        <View style={[box, { gap: 10 }]}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {btn(prof.enabled ? 'Pomiar: WŁ' : 'Pomiar: WYŁ', profToggle, prof.enabled)}
            {btn('Zapisz pomiar do logów', profReport)}
          </View>
          {prof.enabled && profStats().map((x) => (
            <Text key={x.name} style={{ color: '#fff', fontSize: 12.5, fontVariant: ['tabular-nums'] }}>{x.name}: {x.n}× · razem {x.total} ms · max {x.max} ms{x.bytes ? ` · ${(x.bytes / 1048576).toFixed(1)} MB` : ''}</Text>
          ))}
          <Text style={{ color: C.sub, fontSize: 12 }}>Wyłącz pojedynczy efekt, żeby zobaczyć jego koszt (CPU teraz u góry):</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {EFFECTS.map(([k, label]) => btn(`${label}: ${isOff(k) ? 'WYŁ' : 'WŁ'}`, () => toggleEffect(k), isOff(k)))}
          </View>
          {btn('Przywróć efekty', restoreEffects)}
          <Text style={{ color: C.sub, fontSize: 12 }}>Odświeżanie ekranu (profil: {renderProfile()}). Test A/B: po minucie w każdym trybie, potem Kopiuj logi:</Text>
          <Text style={{ color: C.sub, fontSize: 12 }}>Profil JS: 20 s nagrywania tego, co robi wątek JS (używaj apki normalnie), wyniki trafiają do logów.</Text>
          {btn(jsMsg || 'Nagraj profil JS (20 s)', () => { setJsMsg('Nagrywam…'); void runJsProfile(20, setJsMsg); })}
          {btn(screenLock60() ? 'Ekran: zablokowany 60 Hz' : 'Ekran: systemowy', toggleScreenLock60, screenLock60())}
        </View>

        <Text style={{ color: '#fff', fontSize: 19, fontWeight: '700', marginTop: 14 }}>Logi i incydenty</Text>
        <View style={[box, { gap: 8 }]}>
          {incidentList().length ? incidentList().slice(-6).map((l, i) => <Text key={i} style={{ color: '#ffb86b', fontSize: 12 }}>{l}</Text>) : <Text style={{ color: C.sub, fontSize: 12.5 }}>Brak przycięć w tej sesji.</Text>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {btn('Kopiuj logi', () => void shareLogs())}
            {btn('Wyczyść', clearLogs)}
          </View>
        </View>

        <Text style={{ color: C.dim, fontSize: 11.5, lineHeight: 17, marginTop: 10 }}>Porównanie z Bossem: posłuchaj tyle samo czasu w Bossie i zanotuj spadek baterii (Ustawienia → Bateria pokazuje też udział każdej apki).</Text>
      </View>
    </ScrollView>
  );
}
