// The menu of the big window: the wordmark, the three tabs, the playlists kept on this device, settings.
import { Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useLocalLists } from '../store/local';
import { Cover } from './bits';
import { nav, useNav, type Tab } from './nav';
import { C } from './theme';
import { isMac, SIDE } from './wide';
import { Wordmark } from './Wordmark';

type Item = { id: Tab; label: string; Icon: (p: { color: string; size?: number }) => React.ReactNode };
const Row = ({ on, label, icon, onPress }: { on?: boolean; label: string; icon: React.ReactNode; onPress: () => void }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }}
    style={({ pressed, hovered }: any) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 42, paddingHorizontal: 12, borderRadius: 11, backgroundColor: on ? 'rgba(255,255,255,.1)' : pressed || hovered ? 'rgba(255,255,255,.05)' : 'transparent' })}>
    {icon}<Text numberOfLines={1} style={{ flex: 1, color: on ? '#fff' : C.sub, fontSize: 15, fontWeight: on ? '700' : '600' }}>{label}</Text>
  </Pressable>
);

export function Sidebar({ tabs, top, bottom }: { tabs: Item[]; top: number; bottom: number }) {
  const { tab, stack } = useNav(), lists = useLocalLists(), open = stack[stack.length - 1];
  return (
    <View style={{ position: 'absolute', left: 0, top: 0, bottom, width: SIDE, paddingTop: Math.max(top, isMac ? 30 : 0) + 10, paddingHorizontal: 12, backgroundColor: '#0e0e12', borderRightWidth: .5, borderRightColor: C.line }}>
      <View style={{ paddingLeft: 10, paddingBottom: 18 }}><Wordmark size={27} /></View>
      <View style={{ gap: 2 }}>
        {tabs.map((x) => <Row key={x.id} on={!open && tab === x.id} label={x.label} icon={<x.Icon color={!open && tab === x.id ? C.accent : C.sub} size={21} />} onPress={() => nav.tab(x.id)} />)}
      </View>
      <ScrollView style={{ flex: 1, marginTop: 20 }} showsVerticalScrollIndicator={false}>
        {lists.length > 0 && <Text style={{ color: C.dim, fontSize: 11.5, fontWeight: '800', letterSpacing: 1, paddingLeft: 12, paddingBottom: 6 }}>PLAYLISTY</Text>}
        {lists.map((l) => <Row key={l.id} on={open?.id === l.id} label={l.title} icon={<Cover uri={l.tracks[0]?.artworkUrl} size={28} radius={6} />} onPress={() => { nav.tab(tab); nav.open({ type: 'collection', id: l.id, title: l.title }); }} />)}
      </ScrollView>
      <View style={{ paddingVertical: 10 }}>
        <Row on={open?.type === 'settings'} label="Ustawienia" onPress={() => { nav.tab(tab); nav.open({ type: 'settings', id: 'settings', title: 'Ustawienia' }); }}
          icon={<Svg width={21} height={21} viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth={1.7} strokeLinecap="round"><Path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5" /></Svg>} />
      </View>
    </View>
  );
}
