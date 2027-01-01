// Ustawienia: the modes (what each does), graphics quality, diagnostics. Opened from the home header and Library.
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, Text, View } from 'react-native';

import { QUALITIES, setClipPrefs, useClipPrefs } from '../../store/clipPrefs';
import { hasFx, slowLabel } from '../../store/fx';
import { restoreBackup, shareBackup, useBackup } from '../../store/backup';
import { setMode, useModes } from '../../store/modes';
import { setQuality, useQuality, type QualitySetting } from '../../store/quality';
import { addResident, removeResident, useResidents } from '../../store/residents';
import { otaBeta } from '../../ota';
import { ResidentMark } from '../Resident';
import { BackBar } from '../BackBar';
import { BigTitle } from '../BigTitle';
import { tap } from '../haptics';
import { nav } from '../nav';
import { C } from '../theme';
import { isMac } from '../wide';

function Group({ title, about, children }: { title: string; about: string; children: React.ReactNode }) {
  return (
    <View style={{ marginHorizontal: 16, marginTop: 22 }}>
      <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{title}</Text>
      <Text style={{ color: C.sub, fontSize: 13, marginTop: 3, marginBottom: 10 }}>{about}</Text>
      <View style={{ borderRadius: 16, backgroundColor: 'rgba(255,255,255,.05)', overflow: 'hidden' }}>{children}</View>
    </View>
  );
}
const line = { borderBottomWidth: .5, borderBottomColor: 'rgba(255,255,255,.08)' } as const;
/** The Mac turns the system switch into a small checkbox that sits off its line. */
const Toggle = ({ value, label, onChange }: { value: boolean; label: string; onChange: (v: boolean) => void }) => (
  <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} style={{ width: 44, height: 26, borderRadius: 13, padding: 3, backgroundColor: value ? C.accent : 'rgba(255,255,255,.16)', alignItems: value ? 'flex-end' : 'flex-start' }}>
    <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff' }} />
  </Pressable>
);
function Row({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, paddingHorizontal: 14, ...line }}>
      <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600', flexShrink: 1 }}>{label}</Text>
      {isMac ? <Toggle value={value} label={label} onChange={(v) => { tap(); onChange(v); }} /> : <Switch value={value} onValueChange={(v) => { tap(); onChange(v); }} accessibilityLabel={label} trackColor={{ true: C.accent }} />}
    </View>
  );
}
function Pick<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <View style={{ paddingHorizontal: 14, paddingVertical: 12, ...line }}>
      <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600', marginBottom: 9 }}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {options.map(([v, name]) => {
          const on = v === value;
          return (
            <Pressable key={String(v)} onPress={() => { tap(); onChange(v); }} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${label}: ${name}`}
              style={({ pressed }) => ({ flex: 1, minHeight: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, backgroundColor: on ? '#fff' : pressed ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.08)' })}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: on ? '#000' : '#fff', fontSize: 13, fontWeight: '700' }}>{name}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Backup() {
  const b = useBackup(), [busy, setBusy] = useState(false);
  const run = (f: () => Promise<string>, title: string) => async () => {
    if (busy) return;
    tap(); setBusy(true);
    try { const msg = await f(); if (msg) Alert.alert(title, msg); } catch (e: any) { Alert.alert('Nie udało się', e?.message || String(e)); } finally { setBusy(false); }
  };
  const days = b.at ? Math.floor((Date.now() - b.at) / 864e5) : -1;
  const button = (label: string, onPress: () => void, main: boolean) => (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: main ? '#fff' : 'rgba(255,255,255,.1)', opacity: busy ? .5 : pressed ? .7 : 1 })}>
      <Text style={{ color: main ? '#000' : '#fff', fontSize: 14, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  return (
    <Group title="Kopia zapasowa" about="Playlisty z telefonu, serduszka, historia słuchania i ustawienia trybów w jednym pliku. Bez logowania i bez pobranych numerów.">
      <View style={{ padding: 14, gap: 12 }}>
        <Text style={{ color: days < 0 || days > 14 ? '#ffd27a' : C.sub, fontSize: 13.5 }}>{days < 0 ? 'Nie masz jeszcze żadnej kopii.' : days === 0 ? 'Ostatnia kopia: dzisiaj.' : `Ostatnia kopia: ${days === 1 ? 'wczoraj' : `${days} dni temu`}.`}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {button('Zapisz kopię', run(shareBackup, 'Kopia zapisana'), true)}
          {button('Przywróć', run(restoreBackup, 'Przywrócone'), false)}
        </View>
      </View>
    </Group>
  );
}

// Test channel only: residents come from a file until the public version has their list on the server.
function Residents() {
  const all = useResidents();
  const add = async () => { tap(); try { const msg = await addResident(); if (msg) Alert.alert('Jest resident', msg); } catch (e: any) { Alert.alert('Nie udało się', e?.message || String(e)); } };
  return (
    <Group title="Residenci" about="Znaczek przy nazwie i własne tło w odtwarzaczu. Tylko na tym telefonie.">
      {all.map((r) => (
        <Pressable key={r.name} accessibilityRole="button" accessibilityLabel={`Usuń residenta ${r.name}`} onPress={() => Alert.alert(r.name, 'Zabrać znaczek i tło?', [{ text: 'Zostaw', style: 'cancel' }, { text: 'Zabierz', style: 'destructive', onPress: () => removeResident(r.name) }])}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 14, ...line }}>
          <Text style={{ flex: 1, color: '#fff', fontSize: 15, fontWeight: '600' }}>{r.name}</Text><ResidentMark artist={r.name} size={16} word />
        </Pressable>
      ))}
      <Pressable onPress={add} accessibilityRole="button" style={{ minHeight: 52, paddingHorizontal: 14, justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>Wgraj plik residenta</Text></Pressable>
    </Group>
  );
}

const MIX = {
  auto: 'Numery nakładają się na siebie, a jak tempo na to pozwala, to równo w bit.',
  fade: 'Numery nakładają się na siebie, a jak tempo na to pozwala, to równo w bit.',
  cut: 'Nigdy się nie nakładają, następny wchodzi na uderzeniu.',
};
export function Settings() {
  const m = useModes(), q = useQuality(), clip = useClipPrefs();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: 170 }}>
      <BackBar />
      <BigTitle>Ustawienia</BigTitle>
      {hasFx && <>
        <Group title="OVERSTIMULATED" about="Co odpala przycisk „Wszystko naraz”. Zmiany działają od następnego włączenia.">
          <Pick label="Tempo" value={m.over.slow} options={[[-.5, slowLabel(-.5).replace('SLOWED ', '')], [0, '1×'], [.2, slowLabel(.2).replace('NIGHTCORE ', '')], [.4, slowLabel(.4).replace('NIGHTCORE ', '')], [.8, slowLabel(.8).replace('NIGHTCORE ', '')]]} onChange={(slow) => setMode('over', { slow })} />
          <Row label="Beat" value={m.over.beat} onChange={(beat) => setMode('over', { beat })} />
          <Row label="8D" value={m.over.spin} onChange={(spin) => setMode('over', { spin })} />
          <Row label="Bas w łapie" value={m.over.hand} onChange={(hand) => setMode('over', { hand })} />
          <Row label="Winyl" value={m.over.vinyl} onChange={(vinyl) => setMode('over', { vinyl })} />
          <Row label="Przejścia" value={m.over.cross} onChange={(cross) => setMode('over', { cross })} />
          <Row label="Zza ściany, wjazd na dropie" value={m.over.wall} onChange={(wall) => setMode('over', { wall })} />
        </Group>
        <Group title="Spanko" about="Ciemno i bez ruchu. Dźwięku nie rusza.">
          <Pick label="Jak ciemno" value={m.spanko.dim} options={[[.25, 'Lekko'], [.45, 'Ciemno'], [.7, 'Jak w dupie']]} onChange={(dim) => setMode('spanko', { dim })} />
          <Pick label="Sam wyłącz muzykę po" value={m.spanko.timer} options={[[0, 'Nigdy'], [15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '60 min']]} onChange={(timer) => setMode('spanko', { timer })} />
        </Group>
        <Group title="Przejścia" about={MIX[m.mix.how]}>
          <Pick label="Jak" value={m.mix.how === 'cut' ? 'cut' : 'auto'} options={[['auto', 'Nakładaj'], ['cut', 'Tnij']]} onChange={(how) => setMode('mix', { how })} />
          {m.mix.how !== 'cut' && <Pick label="Jak długo razem" value={m.mix.beats} options={[[8, 'Krótko'], [16, 'Normalnie'], [32, 'Długo']]} onChange={(beats) => setMode('mix', { beats })} />}
        </Group>
      </>}
      <Group title="Teledysk" about={clip.q === 'auto' ? 'Jakość dobiera się do tego, jak szybki masz teraz net.' : 'Jakość ustawiona na stałe. Na słabym necie klip może się zacinać.'}>
        <Pick label="Jakość" value={clip.q} options={QUALITIES} onChange={(v) => setClipPrefs({ q: v })} />
        <Row label="Na pełnym ekranie bez czarnych pasków" value={clip.fill} onChange={(fill) => setClipPrefs({ fill })} />
      </Group>
      <Group title="Grafika" about={q.setting === 'auto' ? 'Dobiera się do telefonu i schodzi niżej, gdy się grzeje.' : 'Ustawiona na stałe.'}>
        <Pick<QualitySetting> label="Jakość" value={q.setting} options={[['auto', 'Auto'], ['high', 'Wysoka'], ['medium', 'Średnia'], ['low', 'Niska']]} onChange={(v) => setQuality(v)} />
      </Group>
      <Backup />
      {otaBeta() && <Residents />}
      <Pressable onPress={() => nav.open({ type: 'diag', id: 'diag', title: 'Diagnostyka' })} accessibilityRole="button"
        style={({ pressed }) => ({ margin: 16, marginTop: 24, padding: 14, borderRadius: 16, backgroundColor: pressed ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.05)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' })}>
        <View><Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>Diagnostyka zasilania</Text><Text style={{ color: C.sub, fontSize: 12.5, marginTop: 2 }}>CPU, bateria na godzinę, temperatura, logi</Text></View>
        <Text style={{ color: C.sub, fontSize: 20 }}>›</Text>
      </Pressable>
    </ScrollView>
  );
}
