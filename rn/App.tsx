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
import { DeskBar } from './src/ui/DeskBar';
import { Sidebar } from './src/ui/Sidebar';
import { useMacKeys } from './src/ui/keys';
import { BAR, SIDE, useArea } from './src/ui/wide';
import { nav, useNav, type Tab } from './src/ui/nav';
import { usePlayer } from './src/ui/usePlayer';
import { NowPlaying, type Panel } from './src/ui/NowPlaying';
import { Search } from './src/ui/Search';
import { checkOta } from './src/ota';
import './src/store/history';
import { NightDim } from './src/ui/NightDim';
import { Settings } from './src/ui/screens/Settings';
import './src/store/beat';
import './src/store/mix';
import './src/store/diag';
import { StackView } from './src/ui/Stack';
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
  const [panel, setPanel] = useState<Panel>('art'); // what the player opens on (the big window's buttons)
  const { wide } = useArea(), bar = usePlayer((s) => !!s.queue[s.index]);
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
  const open = (p: Panel = 'art') => { setPanel(p); setNp(true); };
  useMacKeys({ escape: () => { if (np) setNp(false); else if (top) nav.back(); }, player: () => (np ? setNp(false) : open()), lyrics: () => { setNp(false); setTimeout(() => open('lyrics'), 30); }, queue: () => { setNp(false); setTimeout(() => open('queue'), 30); } });
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: ins.top }}>
      <EngineHost />
      <MinterHost />
      <View style={{ flex: 1, marginLeft: wide ? SIDE : 0, marginBottom: wide && bar ? BAR : 0 }}>
      <StackView stack={stack} base={<>
        <View style={{ flex: 1, display: tab === 'home' ? 'flex' : 'none' }}><Home ready={ready} active={tab === 'home' && !top && !np} onLoaded={() => setHomeReady(true)} /></View>
        <View style={{ flex: 1, display: tab === 'search' ? 'flex' : 'none' }}><Search shown={tab === 'search'} /></View>
        <View style={{ flex: 1, display: tab === 'library' ? 'flex' : 'none' }}><Library ready={ready} active={tab === 'library' && !top && !np} /></View>
      </>} render={(sc) => (<>
        {sc.type === 'collection' && <Collection id={sc.id} title={sc.title} />}
        {sc.type === 'artist' && <Artist id={sc.id} />}
        {sc.type === 'downloads' && <Downloads />}
        {sc.type === 'dripped' && <Dripped />}
        {sc.type === 'dna' && <MusicDNA />}
        {sc.type === 'diag' && <Diagnostics />}
        {sc.type === 'settings' && <Settings />}
      </>)} />
      </View>
      {wide ? <><Sidebar tabs={TABS} top={ins.top} bottom={bar ? BAR : 0} /><DeskBar onOpen={open} /></> : <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: ins.bottom, backgroundColor: 'rgba(14,14,16,.94)' }}>
        <MiniPlayer onOpen={() => open()} />
        <View style={{ flexDirection: 'row', borderTopWidth: .5, borderTopColor: C.line }}>
          {TABS.map((x) => (
            <Pressable key={x.id} onPress={() => nav.tab(x.id)} accessibilityRole="tab" accessibilityState={{ selected: tab === x.id }}
              style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
              <x.Icon color={tab === x.id ? C.accent : C.dim} />
              <Text style={{ color: tab === x.id ? C.accent : C.dim, fontWeight: '600', fontSize: 10.5 }}>{x.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>}
      <NowPlaying visible={np} start={panel} onClose={() => setNp(false)} onCar={() => { setNp(false); setTimeout(() => setCar(true), 450); }} />
      <Car visible={car} onClose={() => setCar(false)} />
      <SheetHost />
      <DialogHost />
      <Splash ready={homeReady} />
      <StatusBar style="light" />
    </View>
  );
}

export default function App() {
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><Shell /><NightDim /></SafeAreaProvider></GestureHandlerRootView>;
}
