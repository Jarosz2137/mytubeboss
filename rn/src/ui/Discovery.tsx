// Dripcovery (Boss DiscoverySheet): music recommended from the playing track. Related first, then
// Up Next, skipping what's already queued. Swipe down (or tap outside / ×) to close.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { engine } from '../engine/engine';
import * as player from '../player/player';
import type { Track } from '../sources/MusicSource';
import { YouTubeSource, isPlayable, toTrack } from '../sources/YouTubeSource';
import { Cover, Loading } from './bits';
import { SwipeDown } from './gestures';
import { PlusIcon } from './icons';
import { C } from './theme';

const SHOWN = 6;
const cache = new Map<string, { at: number; tracks: Track[] }>();
export async function discover(id: string, refresh = false): Promise<Track[]> {
  const c = cache.get(id);
  if (!refresh && c && Date.now() - c.at < 300000) return c.tracks;
  const [rel, up] = await Promise.allSettled([YouTubeSource.related!(id), engine.call<any[]>('upNext', id).then((x) => (x || []).filter(isPlayable).map(toTrack))]);
  const items = [...(rel.status === 'fulfilled' ? rel.value : []), ...(up.status === 'fulfilled' ? up.value : [])];
  if (!items.length && rel.status === 'rejected') throw rel.reason;
  const queued = new Set(player.getState().queue.map((t) => t.id));
  const seen = new Set([id]);
  const uniq = items.filter((t) => t.id && !seen.has(t.id) && (seen.add(t.id), true));
  const fresh = uniq.filter((t) => !queued.has(t.id));
  const tracks = (fresh.length >= 6 ? fresh : [...fresh, ...uniq.filter((t) => queued.has(t.id))]).slice(0, 12);
  cache.set(id, { at: Date.now(), tracks });
  return tracks;
}

const Spark = ({ color, size = 13 }: { color: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round"><Path d="M12 2 15 9l7 3-7 3-3 7-3-7-7-3 7-3z" /></Svg>
);
const PlayTri = ({ color = '#fff' }: { color?: string }) => <Svg width={16} height={16} viewBox="0 0 24 24"><Path d="m9 5 11 7-11 7z" fill={color} /></Svg>;

export function DiscoveryLink({ onPress, accent }: { onPress: () => void; accent: string }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel="Odkryj podobną muzykę"
      style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32, paddingHorizontal: 14 }}>
      <Spark color={accent} />
      <Text style={{ color: 'rgba(255,255,255,.62)', fontSize: 10, fontWeight: '800', letterSpacing: 1.8 }}>DRIPCOVERY</Text>
      <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,.62)" strokeWidth={1.8} strokeLinecap="round"><Path d="m6 15 6-6 6 6" /></Svg>
    </Pressable>
  );
}

export function DiscoverySheet({ seed, onClose, c1 = '#666' }: { seed: Track | null; onClose: () => void; c1?: string }) {
  const [items, setItems] = useState<Track[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!seed) return;
    let live = true;
    setItems(null); setError(false);
    discover(seed.id, retry > 0).then((t) => live && setItems(t)).catch(() => live && setError(true));
    return () => { live = false; };
  }, [seed?.id, retry]);
  const play = (i: number) => { if (items) void player.playQueue(items, i); onClose(); };
  const next = (t: Track) => { player.addNext(t); onClose(); };
  const small = { fontSize: 10, fontWeight: '800' as const, letterSpacing: 1.4, color: 'rgba(255,255,255,.5)' };
  return (
    <Modal visible={!!seed} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.45)' }} onPress={onClose} accessibilityLabel="Zamknij Dripcovery" />
      <SwipeDown capture slide onClose={onClose} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flex: 0, maxHeight: '86%' }}>
        <LinearGradient colors={[`${c1}33`, '#141418']} locations={[0, .65]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={{ backgroundColor: '#17171c', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,.1)', paddingTop: 10, paddingHorizontal: 20, paddingBottom: 34 }}>
          <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.25)', marginBottom: 12 }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ ...small, color: c1 }}>DRIPCOVERY</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Zamknij"><Text style={{ color: C.sub, fontSize: 24 }}>×</Text></Pressable>
          </View>
          <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800', letterSpacing: -.6, marginTop: 6 }}>Odkrywaj dalej.</Text>
          <Text style={{ color: C.sub, fontSize: 13, marginBottom: 12 }}>Muzyka polecana na podstawie tego utworu.</Text>
          {seed && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, backgroundColor: 'rgba(255,255,255,.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,.08)', borderRadius: 12 }}>
              <Cover uri={seed.artworkUrl} size={44} radius={7} />
              <View style={{ flex: 1 }}><Text style={small}>PUNKT WYJŚCIA</Text><Text style={{ color: '#fff', fontWeight: '700' }} numberOfLines={1}>{seed.title}</Text><Text style={{ color: C.sub, fontSize: 12.5 }} numberOfLines={1}>{seed.artist}</Text></View>
            </View>
          )}
          {error ? (
            <Pressable onPress={() => setRetry((x) => x + 1)} style={{ padding: 24, alignItems: 'center' }}><Text style={{ color: C.sub }}>Nie udało się pobrać rekomendacji. Stuknij, żeby spróbować ponownie.</Text></Pressable>
          ) : items === null ? <Loading /> : !items.length ? (
            <Pressable onPress={() => setRetry((x) => x + 1)} style={{ padding: 24, alignItems: 'center' }}><Text style={{ color: C.sub }}>Brak rekomendacji dla tego utworu. Stuknij, żeby odświeżyć.</Text></Pressable>
          ) : (
            <>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 15, marginBottom: 6 }}>
                <Text style={small}>NASTĘPNY KIERUNEK</Text>
                <Pressable onPress={() => setRetry((x) => x + 1)} hitSlop={10} accessibilityLabel="Odśwież rekomendacje">
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d="M20 7v5h-5M20 12a8 8 0 1 0-3 6" /></Svg>
                </Pressable>
              </View>
              {/* Featured + 5 fit on screen without scrolling (a scroll list fought the swipe-down gesture);
                  "Odtwórz miks" still plays the whole set. */}
              <View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, borderWidth: 1, borderColor: `${c1}59`, borderRadius: 15, padding: 10, backgroundColor: `${c1}24` }}>
                  <Pressable onPress={() => play(0)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Cover uri={items[0].artworkUrl} size={58} radius={9} />
                    <View style={{ flex: 1 }}><Text style={{ ...small, color: c1 }}>POLECANE</Text><Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }} numberOfLines={1}>{items[0].title}</Text><Text style={{ color: C.sub, fontSize: 12.5 }} numberOfLines={1}>{items[0].artist}</Text></View>
                    <PlayTri />
                  </Pressable>
                  <Pressable onPress={() => next(items[0])} style={{ width: 36, height: 40, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Dodaj polecany utwór jako następny"><PlusIcon color={C.sub} size={20} /></Pressable>
                </View>
                {items.slice(1, SHOWN).map((t, i) => (
                  <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 61, gap: 5, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,.06)' }}>
                    <Pressable onPress={() => play(i + 1)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <Cover uri={t.artworkUrl} size={44} radius={7} />
                      <View style={{ flex: 1 }}><Text style={{ color: '#fff', fontSize: 14.5 }} numberOfLines={1}>{t.title}</Text><Text style={{ color: C.sub, fontSize: 12.5 }} numberOfLines={1}>{t.artist}</Text></View>
                    </Pressable>
                    <Pressable onPress={() => next(t)} style={{ width: 36, height: 40, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={`Zagraj następnie ${t.title}`}><PlusIcon color={C.sub} size={20} /></Pressable>
                  </View>
                ))}
              </View>
              <Pressable onPress={() => play(0)} style={{ marginTop: 12, minHeight: 48, borderRadius: 13, backgroundColor: `${c1}33`, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 }}>
                <PlayTri /><Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>Odtwórz miks</Text><Text style={{ color: C.sub, fontSize: 12 }}>{items.length} utworów</Text>
              </Pressable>
            </>
          )}
        </LinearGradient>
      </SwipeDown>
    </Modal>
  );
}
