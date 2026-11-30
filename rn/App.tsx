import { Unbounded_800ExtraBold, useFonts } from '@expo-google-fonts/unbounded';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { engine, EngineHost } from './src/engine/engine';
import { Collection } from './src/ui/Collection';
import { Home } from './src/ui/Home';
import { Library } from './src/ui/Library';
import { MiniPlayer } from './src/ui/MiniPlayer';
import { nav, useNav, type Tab } from './src/ui/nav';
import { NowPlaying } from './src/ui/NowPlaying';
import { Search } from './src/ui/Search';
import { loadFlags } from './src/ui/colors';
import { HomeIcon, LibraryIcon, SearchIcon } from './src/ui/icons';
import { C } from './src/ui/theme';

// Dripring app shell (step 4, docs/NATIVE-PLAN.md): tabs, opened collections, mini player, now playing.
// The headless data engine lives in EngineHost; playback is native (modules/drip-audio).
const TABS = [{ id: 'home' as Tab, label: 'Główna', Icon: HomeIcon }, { id: 'search' as Tab, label: 'Szukaj', Icon: SearchIcon }, { id: 'library' as Tab, label: 'Biblioteka', Icon: LibraryIcon }];

function Shell() {
  const ins = useSafeAreaInsets();
  const { tab, stack } = useNav();
  const [ready, setReady] = useState(false);
  const [np, setNp] = useState(false);
  useEffect(() => engine.on('ready', () => { setReady(true); void loadFlags(); }), []);
  const top = stack[stack.length - 1];
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: ins.top }}>
      <EngineHost />
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1, display: tab === 'home' && !top ? 'flex' : 'none' }}><Home ready={ready} /></View>
        <View style={{ flex: 1, display: tab === 'search' && !top ? 'flex' : 'none' }}><Search /></View>
        <View style={{ flex: 1, display: tab === 'library' && !top ? 'flex' : 'none' }}><Library ready={ready} /></View>
        {top && <Collection key={top.id} id={top.id} title={top.title} />}
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: ins.bottom, backgroundColor: 'rgba(11,10,16,.94)' }}>
        <MiniPlayer onOpen={() => setNp(true)} />
        <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.line }}>
          {TABS.map((x) => (
            <Pressable key={x.id} onPress={() => nav.tab(x.id)} accessibilityRole="tab" accessibilityState={{ selected: tab === x.id }}
              style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
              <x.Icon color={tab === x.id ? '#fff' : C.sub} />
              <Text style={{ color: tab === x.id ? '#fff' : C.sub, fontWeight: '700', fontSize: 12 }}>{x.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <NowPlaying visible={np} onClose={() => setNp(false)} />
      <StatusBar style="light" />
    </View>
  );
}

export default function App() {
  useFonts({ Unbounded_800ExtraBold });
  return <SafeAreaProvider><Shell /></SafeAreaProvider>;
}
