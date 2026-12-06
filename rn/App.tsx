import './src/store/log';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { engine, EngineHost } from './src/engine/engine';
import { MinterHost } from './src/yt/minter';
import * as playerApi from './src/player/player';
import { Collection } from './src/ui/Collection';
import { Home } from './src/ui/Home';
import { Library } from './src/ui/Library';
import { MiniPlayer } from './src/ui/MiniPlayer';
import { nav, useNav, type Tab } from './src/ui/nav';
import { NowPlaying } from './src/ui/NowPlaying';
import { Search } from './src/ui/Search';
import { checkOta } from './src/ota';
import './src/store/history';
import './src/store/beat';
import './src/store/diag';
import { SwipeBack } from './src/ui/gestures';
import { SheetHost } from './src/ui/sheets';
import { DialogHost } from './src/ui/dialogs';
import { Splash } from './src/ui/Splash';
import { Car } from './src/ui/Car';
import { Artist } from './src/ui/screens/Artist';
import { Downloads } from './src/ui/screens/Downloads';
import { Diagnostics } from './src/ui/screens/Diagnostics';
import { Dripped } from './src/ui/screens/Dripped';
import { MusicDNA } from './src/ui/screens/MusicDNA';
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
  const [homeReady, setHomeReady] = useState(false);
  const [car, setCar] = useState(false);
  useEffect(() => { void checkOta(); }, []);
  // A track is waiting in the player: prepare the playback session (account, PO token, YouTube player)
  // a few seconds after start, so pressing play doesn't wait for it.
  useEffect(() => {
    const t = setTimeout(() => { if (playerApi.current()) void engine.call('warmup').catch(() => {}); }, 4000);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => engine.on('ready', () => { setReady(true); void loadFlags(); }), []);
  const top = stack[stack.length - 1];
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: ins.top }}>
      <EngineHost />
      <MinterHost />
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1, display: tab === 'home' && !top ? 'flex' : 'none' }}><Home ready={ready} active={tab === 'home' && !top && !np} onLoaded={() => setHomeReady(true)} /></View>
        <View style={{ flex: 1, display: tab === 'search' && !top ? 'flex' : 'none' }}><Search /></View>
        <View style={{ flex: 1, display: tab === 'library' && !top ? 'flex' : 'none' }}><Library ready={ready} active={tab === 'library' && !top && !np} /></View>
        {top && (
          <SwipeBack key={top.type + top.id + stack.length} onBack={nav.back}>
            <View style={{ flex: 1, backgroundColor: C.bg }}>
              {top.type === 'collection' && <Collection id={top.id} title={top.title} />}
              {top.type === 'artist' && <Artist id={top.id} />}
              {top.type === 'downloads' && <Downloads />}
              {top.type === 'dripped' && <Dripped />}
              {top.type === 'dna' && <MusicDNA />}
              {top.type === 'diag' && <Diagnostics />}
            </View>
          </SwipeBack>
        )}
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: ins.bottom, backgroundColor: 'rgba(14,14,16,.94)' }}>
        <MiniPlayer onOpen={() => setNp(true)} />
        <View style={{ flexDirection: 'row', borderTopWidth: .5, borderTopColor: C.line }}>
          {TABS.map((x) => (
            <Pressable key={x.id} onPress={() => nav.tab(x.id)} accessibilityRole="tab" accessibilityState={{ selected: tab === x.id }}
              style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
              <x.Icon color={tab === x.id ? C.accent : C.dim} />
              <Text style={{ color: tab === x.id ? C.accent : C.dim, fontWeight: '600', fontSize: 10.5 }}>{x.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <NowPlaying visible={np} onClose={() => setNp(false)} onCar={() => { setNp(false); setTimeout(() => setCar(true), 450); }} />
      <Car visible={car} onClose={() => setCar(false)} />
      <SheetHost />
      <DialogHost />
      <Splash ready={homeReady} />
      <StatusBar style="light" />
    </View>
  );
}

export default function App() {
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><Shell /></SafeAreaProvider></GestureHandlerRootView>;
}
