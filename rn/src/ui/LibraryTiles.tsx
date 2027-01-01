// Boss library tiles (.lib-grid / .lt): Polubione across the top with a flowing gradient, a beating
// heart and a passing shine; then Pobrane, Import, Nowa playlista, Dripped, Music DNA and the count.
// Motion is transform/opacity only, on the native driver.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import { useArea } from './wide';
import Svg, { Path } from 'react-native-svg';

import { useDownloads } from '../store/downloads';
import { useLocalLists } from '../store/local';
import { isOff, useProf } from '../store/prof';
import { DownloadIcon, PlusIcon } from './icons';
import { C, sh } from './theme';

type TileProps = { title: string; sub: string; icon: React.ReactNode; colors?: string[]; dashed?: boolean; wide?: boolean; onPress: () => void; big?: boolean; children?: React.ReactNode };

function Tile({ title, sub, icon, colors, dashed, wide, onPress, big, children }: TileProps) {
  const { wide: room } = useArea();
  const scale = useRef(new Animated.Value(1)).current;
  const press = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 8 }).start();
  return (
    <Animated.View style={{ width: wide ? '100%' : room ? 190 : '48.3%', flexGrow: room ? 1 : 0, transform: [{ scale }], ...sh('#000', .7, 15, 14) }}>
      <Pressable onPress={onPress} onPressIn={() => press(.96)} onPressOut={() => press(1)} accessibilityRole="button" accessibilityLabel={`${title}, ${sub}`}
        style={{ minHeight: big ? 132 : 112, borderRadius: 22, overflow: 'hidden', borderWidth: .5, borderColor: dashed ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.1)', borderStyle: dashed ? 'dashed' : 'solid', backgroundColor: 'rgba(255,255,255,.06)', justifyContent: 'flex-end', paddingVertical: 14, paddingHorizontal: 16 }}>
        {colors && <LinearGradient colors={colors as [string, string, ...string[]]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', inset: 0 }} />}
        {children}
        <View style={{ position: 'absolute', top: 14, left: 16 }}>{icon}</View>
        <Text style={{ color: '#fff', fontSize: big ? 24 : 18, fontWeight: '800', letterSpacing: -.2 }}>{title}</Text>
        <Text style={{ color: 'rgba(255,255,255,.72)', fontSize: 12.5, fontWeight: '600', marginTop: 2 }}>{sub}</Text>
      </Pressable>
    </Animated.View>
  );
}

function LikedFx({ width, active }: { width: number; active: boolean }) {
  const shine = useRef(new Animated.Value(0)).current;
  const flow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([Animated.timing(shine, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }), Animated.delay(2900), Animated.timing(shine, { toValue: 0, duration: 0, useNativeDriver: true })]));
    const b = Animated.loop(Animated.sequence([Animated.timing(flow, { toValue: 1, duration: 4000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }), Animated.timing(flow, { toValue: 0, duration: 4000, easing: Easing.inOut(Easing.ease), useNativeDriver: true })]));
    if (!active) return;                 // hidden tab: no animation running
    a.start(); b.start();
    return () => { a.stop(); b.stop(); };
  }, [shine, flow, active]);
  return (
    <>
      <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: width * 2, transform: [{ translateX: flow.interpolate({ inputRange: [0, 1], outputRange: [0, -width] }) }] }}>
        <LinearGradient colors={['#ff3d6e', '#c23bd4', '#6a3bff', '#c23bd4', '#ff3d6e']} start={{ x: 0, y: .3 }} end={{ x: 1, y: .7 }} style={{ flex: 1 }} />
      </Animated.View>
      <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, width: width * .5, transform: [{ translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-width * .5, width] }) }] }}>
        <LinearGradient colors={['transparent', 'rgba(255,255,255,.22)', 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
      </Animated.View>
    </>
  );
}

function Heart({ active }: { active: boolean }) {
  const s = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(s, { toValue: 1.18, duration: 180, useNativeDriver: true }), Animated.timing(s, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(s, { toValue: 1.12, duration: 160, useNativeDriver: true }), Animated.timing(s, { toValue: 1, duration: 260, useNativeDriver: true }), Animated.delay(820)]));
    if (!active) return;
    a.start(); return () => a.stop();
  }, [s, active]);
  return <Animated.Text style={{ color: '#fff', fontSize: 34, lineHeight: 38, transform: [{ scale: s }] }}>♥</Animated.Text>;
}

const DnaIcon = () => (
  <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={1.5} strokeLinecap="round">
    <Path d="M5 2c0 10 14 10 14 20M19 2C19 12 5 12 5 22M8 5h8M8 19h8M9 10h6M9 14h6" />
  </Svg>
);
const Glyph = ({ c }: { c: string }) => <Text style={{ color: '#fff', fontSize: 26, lineHeight: 28 }}>{c}</Text>;

export function LibraryTiles({ signedIn, onLiked, onDownloads, onImport, onNew, onDripped, onDna, c1 = C.c1, active = true }: {
  signedIn: boolean; active?: boolean; onLiked: () => void; onDownloads: () => void; onImport: () => void; onNew: () => void; onDripped: () => void; onDna: () => void; c1?: string;
}) {
  useProf();
  const moving = active && !isOff('anim');
  const { area: width } = useArea();
  const lists = useLocalLists();
  const dl = useDownloads();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16, marginTop: 4, marginBottom: 8 }}>
      {signedIn && <Tile wide big title="Polubione" sub="z Twojego konta YouTube" icon={<Heart active={moving} />} onPress={onLiked}><LikedFx width={width - 32} active={moving} /></Tile>}
      <Tile title="Pobrane" sub={dl.length ? `${dl.length} utw. w telefonie` : 'gra bez internetu'} icon={<DownloadIcon color="#fff" size={26} />} colors={['#1b7a63', '#163e6e']} onPress={onDownloads} />
      <Tile title="Import" sub="Spotify · Apple Music" icon={<Glyph c="⇄" />} colors={['#1db954', '#1a1a22', '#1a1a22', '#fa2d48']} onPress={onImport} />
      <Tile dashed title="Nowa playlista" sub="w telefonie" icon={<PlusIcon color="#fff" size={26} />} onPress={onNew} />
      <Tile title="Dripped" sub="Twoje statystyki" icon={<Glyph c="✦" />} colors={['#ffcf5c', '#ff5e8a', '#7a3cff']} onPress={onDripped} />
      <Tile title="Music DNA" sub="Twój kod muzyczny" icon={<DnaIcon />} colors={['#493875', '#22243f', '#15404b']} onPress={onDna} />
      <View style={{ width: '100%', flexDirection: 'row', alignItems: 'baseline', gap: 10, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 22, backgroundColor: 'rgba(255,255,255,.035)', borderWidth: .5, borderColor: 'rgba(255,255,255,.1)' }}>
        <Text style={{ fontSize: 28, fontWeight: '800', color: c1 }}>{lists.length}</Text>
        <Text style={{ color: 'rgba(255,255,255,.72)', fontSize: 12.5, fontWeight: '600' }}>{lists.length === 1 ? 'playlista' : 'playlist'} w telefonie</Text>
      </View>
    </View>
  );
}
