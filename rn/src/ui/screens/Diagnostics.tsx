// Power diagnostics screen: live CPU of the app, battery, heat, memory, and every session's averages
// (CPU %, battery % per hour while not charging, share of time in the background / playing).
import { ScrollView, Text, View } from 'react-native';

import { summarize, useDiag } from '../../store/diag';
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
  const cur = summarize(session);
  const others = sessions.filter((s) => s.id !== session.id).reverse();
  const pct = (v: number) => `${v.toFixed(1)}%`;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: 170 }}>
      <BackBar />
      <BigTitle>Diagnostyka</BigTitle>
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        <Text style={{ color: C.sub, fontSize: 13, lineHeight: 19 }}>Pomiary robi sama apka co 30 s, także w tle, gdy gra muzyka. CPU to procesor procesu apki (100% = jeden rdzeń w pełni). Silnik YouTube działa w osobnym procesie WebKit i nie wlicza się tutaj, ale iOS i tak dolicza go do baterii apki.</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Stat label="CPU teraz" value={pct(live.cpuPct)} hint="ostatnie 2 s" />
          <Stat label="Bateria" value={live.battery >= 0 ? `${Math.round(live.battery * 100)}%` : '—'} hint={live.charging ? 'ładuje się' : live.lowPower ? 'tryb niskiego zużycia' : 'na baterii'} />
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Stat label="Temperatura" value={THERMAL[live.thermal] || '—'} />
          <Stat label="Pamięć" value={`${Math.round(live.mem)} MB`} />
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
        <Text style={{ color: C.dim, fontSize: 11.5, lineHeight: 17, marginTop: 10 }}>Porównanie z Bossem: posłuchaj tyle samo czasu w Bossie i zanotuj spadek baterii (Ustawienia → Bateria pokazuje też udział każdej apki).</Text>
      </View>
    </ScrollView>
  );
}
