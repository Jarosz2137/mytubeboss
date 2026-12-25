// Search like Boss: big title, search bar with clear, live suggestions, recent searches (kept on the
// phone, removable), results as Boss sections. The field starts empty: after a restart and on each return to the tab;
// what was searched for is one tap away in the recent list.
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { engine } from '../engine/engine';
import type { Section } from '../sources/MusicSource';
import { YouTubeSource } from '../sources/YouTubeSource';
import { jsonFile } from '../store/jsonFile';
import { BigTitle } from './BigTitle';
import { ErrorNote, Loading } from './bits';
import { SearchIcon } from './icons';
import { FeedSection } from './Shelves';
import { C } from './theme';

const snap = jsonFile<{ history: string[] }>('search_v1.json', { history: [] });
const Clock = () => (
  <Svg width={19} height={19} viewBox="0 0 24 24" fill="none" stroke={C.text} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" opacity={.55}><Circle cx={12} cy={12} r={8} /><Path d="M12 7v5l3 2" /></Svg>
);

export function Search({ shown }: { shown: boolean }) {
  const [q, setQ] = useState('');
  const [history, setHistory] = useState(snap.get().history || []);
  const scroll = useRef<ScrollViewInstance>(null);
  const [sug, setSug] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [res, setRes] = useState<{ loading: boolean; data: Section[] | null; error: string }>({ loading: false, data: null, error: '' });
  const req = useRef(0), sugReq = useRef(0);
  const save = (h: string[]) => snap.set({ history: h });

  useEffect(() => {
    const token = ++sugReq.current;
    if (!editing || !q.trim()) { setSug([]); return; }
    const t = setTimeout(() => engine.call<string[]>('suggestions', q.trim()).then((s) => { if (token === sugReq.current) setSug((s || []).map(String).slice(0, 8)); }).catch(() => {}), 220);
    return () => clearTimeout(t);
  }, [q, editing]);

  const run = async (query?: string) => {
    const term = (query ?? q).trim().slice(0, 300);
    if (!term) return;
    const token = ++req.current; sugReq.current++;
    const recent = [term, ...(snap.get().history || []).filter((x) => x.toLocaleLowerCase() !== term.toLocaleLowerCase())].slice(0, 30);
    setQ(term); setHistory(recent); setEditing(false); setSug([]); Keyboard.dismiss();
    save(recent);
    setRes({ loading: true, data: null, error: '' });
    try {
      const data = await YouTubeSource.search(term);
      if (token === req.current) setRes({ loading: false, data, error: '' });
    } catch (e: any) { if (token === req.current) setRes({ loading: false, data: null, error: e?.message || String(e) }); }
  };
  const clear = () => { req.current++; sugReq.current++; setQ(''); setSug([]); setEditing(false); setRes({ loading: false, data: null, error: '' }); };
  // Left for another tab: the next visit starts clean. Opening something from the results stays in this tab.
  useEffect(() => { if (!shown) { Keyboard.dismiss(); clear(); scroll.current?.scrollTo({ y: 0, animated: false }); } }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const remove = (term: string) => { const h = history.filter((x) => x !== term); setHistory(h); save(h); };

  return (
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 170 }}>
      <BigTitle>Szukaj</BigTitle>
      <View style={{ marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.card2, borderRadius: 12, paddingHorizontal: 12, minHeight: 44 }}>
        <SearchIcon color={C.dim} size={18} />
        <TextInput value={q} onChangeText={(v) => { setQ(v.slice(0, 300)); setEditing(true); }} onFocus={() => setEditing(true)}
          onSubmitEditing={() => void run()} returnKeyType="search" placeholder="Wykonawcy, utwory, albumy" placeholderTextColor={C.dim}
          autoCorrect={false} autoCapitalize="none" accessibilityLabel="Szukaj" style={{ flex: 1, color: C.text, fontSize: 17, paddingVertical: 10 }} />
        {!!q && <Pressable onPress={clear} hitSlop={10} accessibilityLabel="Wyczyść wyszukiwanie"><Text style={{ color: C.dim, fontSize: 16 }}>✕</Text></Pressable>}
      </View>
      {editing && sug.length > 0 && (
        <View style={{ marginHorizontal: 16, marginTop: 6 }}>
          {sug.map((s) => (
            <Pressable key={s} onPress={() => void run(s)} style={({ pressed }) => ({ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 11, paddingHorizontal: 4, borderBottomWidth: .5, borderBottomColor: C.line, backgroundColor: pressed ? 'rgba(255,255,255,.05)' : 'transparent' })}>
              <SearchIcon color={C.dim} size={16} /><Text style={{ color: C.text, fontSize: 16, flex: 1 }} numberOfLines={1}>{s}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {!q.trim() && history.length > 0 && (
        <View style={{ marginHorizontal: 16, marginTop: 24 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Text style={{ color: C.text, fontSize: 17, fontWeight: '700' }}>Ostatnie wyszukiwania</Text>
            <Pressable onPress={() => { setHistory([]); save([]); }} hitSlop={8}><Text style={{ color: C.dim, fontSize: 13 }}>Wyczyść</Text></Pressable>
          </View>
          {history.map((term) => (
            <View key={term} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,.07)' }}>
              <Pressable onPress={() => void run(term)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
                <Clock /><Text style={{ color: C.text, fontSize: 15, flex: 1 }} numberOfLines={1}>{term}</Text>
              </Pressable>
              <Pressable onPress={() => remove(term)} accessibilityLabel={`Usuń ${term}`} style={{ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.dim, fontSize: 22 }}>×</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
      {res.loading && <Loading />}
      {!!res.error && <ErrorNote msg={res.error} onRetry={() => void run()} />}
      {!!q.trim() && !editing && res.data?.map((s, i) => <FeedSection key={s.title + i} s={s} />)}
      {!!q.trim() && editing && !sug.length && res.data?.map((s, i) => <FeedSection key={s.title + i} s={s} />)}
    </ScrollView>
  );
}
