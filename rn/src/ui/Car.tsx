// WRUUM WRUUM car mode (Boss CarDashboard): big cover and controls, swipe sideways to skip,
// like, "Moje hity" (Music DNA top), "Odkrywaj" (radio of similar, new songs first).
import { LinearGradient } from 'expo-linear-gradient';
import { useKeepAwake } from 'expo-keep-awake';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, PanResponder, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { carCommand, carRecommendations } from '../lib/carCommands';
import { buildMusicDNA } from '../lib/musicDNA';
import * as player from '../player/player';
import { readHistory } from '../store/history';
import { toggleLike, useLiked } from '../store/likes';
import { Cover } from './bits';
import { usePalette } from './colors';
import { discover } from './Discovery';
import { NextIcon, PauseIcon, PlayIcon, PrevIcon } from './icons';
import { rowTrack } from './screens/Stats';
import { RouteButton } from './RouteButton';
import { fmt } from './theme';
import { usePlayer } from './usePlayer';

const HEART = 'M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.8 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.3 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z';

function KeepAwake() { useKeepAwake('car'); return null; }

export function Car(props: { visible: boolean; onClose: () => void }) {
  return props.visible ? <OpenCar {...props} /> : null;
}

function OpenCar({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const p = usePlayer();
  const t = p.queue[p.index];
  const prev = p.queue[p.index - 1], upcoming = p.queue[p.index + 1] || (p.repeat === 'all' ? p.queue[0] : undefined);
  const pal = usePalette(t?.artworkUrl);
  const ins = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const liked = useLiked(t?.id);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const run = (cmd: string) => {
    if (cmd === 'next') void player.next();
    else if (cmd === 'prev') void player.previous();
    else if (cmd === 'pause') { if (player.getState().playing) void player.toggle(); }
    else if (cmd === 'play') { if (!player.getState().playing) void player.toggle(); }
    else if (cmd === 'like') { const cur = player.current(); if (cur) { toggleLike(cur.id); setNotice('Dodano do ulubionych'); } }
    else if (cmd === 'familiar') familiar();
    else if (cmd === 'discovery') void explore();
    else setNotice('Ta komenda nie działa jeszcze w nowej apce.');
  };
  const voice = async () => {
    if (listening) { setListening(false); setNotice('Mikrofon wyłączony'); DripAudio.stopListening?.().catch(() => {}); return; }
    if (!DripAudio.listen) { setNotice('Sterowanie głosem wymaga nowej IPA.'); return; }
    setListening(true); setNotice('Słucham…');
    try {
      const r = await DripAudio.listen();
      setListening(false);
      if (r.status === 'ok') {
        const cmd = carCommand(r.phrase || '');
        if (cmd) { setNotice('Polecenie rozpoznane'); run(cmd); } else setNotice('Nie rozpoznano polecenia. Spróbuj np. „następna”.');
      } else setNotice(({ 'speech-denied': 'Zezwól na rozpoznawanie mowy w ustawieniach iOS.', 'mic-denied': 'Zezwól na mikrofon w ustawieniach iOS.', timeout: 'Koniec nasłuchiwania.', cancelled: 'Mikrofon wyłączony', unavailable: 'Rozpoznawanie mowy niedostępne.' } as Record<string, string>)[r.status] || 'Nie udało się rozpoznać.');
    } catch { setListening(false); setNotice('Błąd mikrofonu.'); }
  };
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderRelease: (_, g) => { if (Math.abs(g.dx) >= 65) void (g.dx < 0 ? player.next() : player.previous()); },
  }), []);
  const familiar = () => {
    const ranked = buildMusicDNA(readHistory(), 30).ranked.filter((x) => x.id !== t?.id).slice(0, 20);
    if (!ranked.length) { setNotice('Music DNA potrzebuje zapisanych odsłuchów.'); return; }
    void player.playQueue(ranked.map(rowTrack), 0); setNotice('Twoje hity · Music DNA');
  };
  const explore = async () => {
    if (!t || busy) return;
    setBusy(true); setNotice('Szukam podobnej muzyki…');
    try {
      const tracks = carRecommendations(await discover(t.id), readHistory(), t.id);
      if (!tracks.length) setNotice('Brak nowych propozycji.');
      else { void player.playQueue(tracks, 0); setNotice('Radio podobnych utworów'); }
    } catch { setNotice('Nie udało się pobrać propozycji.'); }
    setBusy(false);
  };
  const cover = Math.min(width * .53, height * .26, 250);
  const pct = p.duration ? Math.min(1, p.position / p.duration) : 0;
  const big = { height: Math.min(106, Math.max(66, height * .12)), borderRadius: 22, backgroundColor: 'rgba(255,255,255,.08)', alignItems: 'center' as const, justifyContent: 'center' as const };
  const sec = (label: string, icon: React.ReactNode, onPress: () => void, on = false, disabled = false) => (
    <Pressable key={label} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ flex: 1, minHeight: 66, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 6, opacity: disabled ? .4 : 1,
        backgroundColor: on ? `${pal?.accent || '#ff2d55'}40` : pressed ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.07)' })}>
      {icon}<Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} presentationStyle="overFullScreen" transparent>
      {visible && <KeepAwake />}
      <View style={{ flex: 1, backgroundColor: '#08080b' }}>
        <LinearGradient colors={[`${pal?.c1 || '#ff5e8a'}38`, 'transparent']} start={{ x: .18, y: 0 }} end={{ x: .6, y: .65 }} style={{ position: 'absolute', inset: 0 }} />
        <View style={{ flex: 1, paddingTop: ins.top + 8, paddingBottom: ins.bottom + 12, paddingHorizontal: 18, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ gap: 4 }}>
              <Text style={{ color: '#babac7', fontSize: 10, fontWeight: '700', letterSpacing: 1.3 }}>DRIPRING / DRIVE</Text>
              <Text style={{ color: '#fff', fontSize: 26, fontWeight: '900', letterSpacing: -1 }}>WRUUM WRUUM</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: 'rgba(255,255,255,.07)', alignItems: 'center', justifyContent: 'center' }}><RouteButton size={30} /></View>
            <Pressable onPress={onClose} accessibilityLabel="Zamknij tryb auta" style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: 'rgba(255,255,255,.07)', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 30, lineHeight: 32 }}>×</Text>
            </Pressable>
            </View>
          </View>
          <View {...pan.panHandlers} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
            <Cover uri={t?.artworkUrl} size={cover} radius={20} />
            <View style={{ width: '100%', alignItems: 'center' }}>
              <Text style={{ color: '#ffcb83', fontSize: 11, letterSpacing: 2, fontWeight: '900', marginBottom: 5 }}>{p.loading ? 'ŁADOWANIE' : p.playing ? 'TERAZ GRA' : 'GOTOWY DO DROGI'}</Text>
              <Text style={{ color: '#fff', fontSize: 30, fontWeight: '900', textAlign: 'center', lineHeight: 33 }} numberOfLines={2}>{t?.title || 'Wybierz muzykę'}</Text>
              <Text style={{ color: '#c3c3cf', fontSize: 18, marginTop: 6 }} numberOfLines={1}>{t?.artist || 'Twoje hity z Music DNA'}</Text>
            </View>
            <View style={{ width: '100%' }}>
              <View style={{ height: 5, borderRadius: 5, backgroundColor: 'rgba(255,255,255,.15)', overflow: 'hidden' }}><View style={{ height: '100%', width: `${pct * 100}%`, backgroundColor: '#ffcb83' }} /></View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 }}>
                <Text style={{ color: '#c3c3cf', fontSize: 12 }}>{fmt(p.position)}</Text><Text style={{ color: '#c3c3cf', fontSize: 12 }}>{fmt(p.duration)}</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                {[['POPRZEDNI', prev?.title], ['NASTĘPNY', upcoming?.title]].map(([k, v]) => (
                  <View key={k} style={{ flex: 1, backgroundColor: 'rgba(255,255,255,.045)', borderRadius: 9, paddingVertical: 7, paddingHorizontal: 9 }}>
                    <Text style={{ color: '#8f8f9c', fontSize: 10, fontWeight: '800', letterSpacing: 1 }}>{k}</Text>
                    <Text style={{ color: '#fff', fontSize: 13 }} numberOfLines={1}>{v || '—'}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Pressable style={{ ...big, flex: 1, opacity: player.live() ? .25 : 1 }} disabled={!t || player.live()} onPress={() => void player.previous()} accessibilityLabel="Poprzedni"><PrevIcon color="#fff" size={40} /></Pressable>
            <Pressable style={{ ...big, flex: 1.35, height: big.height + 14, backgroundColor: pal?.accent || '#ff2d55' }} disabled={!t} onPress={() => void player.toggle()} accessibilityLabel={p.playing ? 'Pauza' : 'Odtwarzaj'}>
              {p.loading ? <ActivityIndicator color="#fff" size="large" /> : p.playing ? <PauseIcon color="#fff" size={46} /> : <PlayIcon color="#fff" size={46} />}
            </Pressable>
            <Pressable style={{ ...big, flex: 1, opacity: player.live() ? .25 : 1 }} disabled={!t || player.live()} onPress={() => void player.next()} accessibilityLabel="Następny"><NextIcon color="#fff" size={40} /></Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 7 }}>
            {sec('Polubione', <Svg width={24} height={24} viewBox="0 0 24 24"><Path d={HEART} fill={liked ? '#fff' : 'none'} stroke="#fff" strokeWidth={2} /></Svg>, () => { if (t) { toggleLike(t.id); if (!liked) setNotice('Dodano do ulubionych'); } }, liked, !t)}
            {sec('Moje hity', <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2}><Path d="M4 3c16 0 0 18 16 18M20 3C4 3 20 21 4 21M7 6h10M9 10h6M9 14h6M7 18h10" /></Svg>, familiar)}
            {sec(listening ? 'Słucham' : 'Głos', <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round"><Path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3" /></Svg>, () => void voice(), listening)}
            {sec('Odkrywaj', busy ? <ActivityIndicator color="#fff" /> : <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2}><Circle cx={12} cy={12} r={9} /><Path d="m15.5 8.5-2 5-5 2 2-5z" /></Svg>, () => void explore(), false, !t || busy)}
          </View>
          <Text style={{ minHeight: 30, fontSize: 12, color: '#c3c3cf', textAlign: 'center' }}>{notice || 'Głos na żądanie: „następna”, „pauza”, „moje hity”. Przesuń okładkę w bok, żeby zmienić utwór.'}</Text>
        </View>
      </View>
    </Modal>
  );
}
