import type React from 'react';
import { useState } from 'react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, PixelRatio, Pressable, StyleSheet, Text, View } from 'react-native';
import { Marquee, MarqueeGroup } from './Marquee';

import type { Track } from '../sources/MusicSource';
import * as player from '../player/player';
import { useMade } from '../store/covers';
import { isDownloaded } from '../store/downloads';
import { Eq } from './Eq';
import { DownloadIcon, PlusIcon } from './icons';
import { openTrackMenu } from './sheets';
import { usePlayer } from './usePlayer';
import { ResidentMark } from './Resident';
import { C, fmt, sh } from './theme';

// YouTube video frames (16:9) are not album covers: cropped to a square they lose the logos and
// faces at the sides. Big covers show the whole frame over a blurred fill of itself; small list
// thumbnails stay cropped (cheap, and the crop reads fine at that size).
export const isVideoFrame = (uri?: string) => !!uri && /i\.ytimg\.com\/vi(_webp)?\//.test(uri);
// Covers come as 1200 px URLs (the player needs them big). A 48-180 pt tile asks Google's image server
// for just its own pixel size instead: a fraction of the download and of the decode, which on Android
// was decoded while scrolling and dropped frames. Video frames (i.ytimg) have fixed sizes and stay.
export function sized(uri: string | undefined, size: number) {
  if (!uri || !/googleusercontent\.com|ggpht\.com/.test(uri)) return uri;
  const px = Math.min(1200, Math.ceil((size * PixelRatio.get()) / 60) * 60);
  if (/=w\d+-h\d+/.test(uri)) return uri.replace(/=w\d+-h\d+/, `=w${px}-h${px}`);
  if (/=s\d+/.test(uri)) return uri.replace(/=s\d+/, `=s${px}`);
  return uri;
}

// The address YouTube Music gives for a frame carries crop parameters (?sqp=…): it is often zoomed in and
// loses the titles at the edges. The plain files are the whole picture. The big ones don't exist for every
// clip (404), so the next one is tried; hqdefault always exists (4:3, with bars that the 16:9 box cuts off).
// Offline, with none of them in the cache, the given address is the last resort.
const missing = new Map<string, number>(); // clip → how many files of the list it lacks (this run)
export function frames(uri: string, size: number) {
  const id = uri.match(/\/vi(?:_webp)?\/([\w-]{11})\//)?.[1];
  if (!id) return [uri];
  const names = size >= 200 ? ['maxresdefault', 'hq720', 'hqdefault'] : ['hqdefault'];
  return [...names.map((n) => `https://i.ytimg.com/vi/${id}/${n}.jpg`), uri];
}
function Frame({ uri, size }: { uri: string; size: number }) {
  const list = frames(uri, size);
  const [at, setAt] = useState(() => Math.min(missing.get(list[0]) ?? 0, list.length - 1));
  const h = Math.round(size * 9 / 16);
  return (
    <Image source={{ uri: list[at] }} style={{ position: 'absolute', left: 0, top: Math.round((size - h) / 2), width: size, height: h }} contentFit="cover" transition={150} cachePolicy="memory-disk"
      onLoad={() => { if (at < list.length - 1) missing.set(list[0], at); }}
      onError={() => setAt((n) => (n === at && n < list.length - 1 ? n + 1 : n))} />
  );
}

// The finished picture once it is made (store/covers.ts): one without its bars that is about square fills the cover.
function ClipCover({ uri, size, radius }: { uri: string; size: number; radius: number }) {
  const m = useMade(uri, size >= 200), square = !!m && m.aspect > .93 && m.aspect < 1.07; // an old 4:3 clip is not one: filling cut its sides
  return (
    <View style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden', backgroundColor: C.card }}>
      {!square && <Image source={{ uri: m?.uri || uri }} blurRadius={24} style={{ position: 'absolute', inset: 0, opacity: .75 }} contentFit="cover" cachePolicy="memory-disk" />}
      {m ? <Image source={{ uri: m.uri }} style={{ position: 'absolute', inset: 0 }} contentFit={square ? 'cover' : 'contain'} transition={150} cachePolicy="memory-disk" />
        : <Frame key={uri} uri={uri} size={size} />}
    </View>
  );
}

export function Cover({ uri: full, size, radius = 8 }: { uri?: string; size: number; radius?: number }) {
  const uri = sized(full, size);
  if (size >= 120 && isVideoFrame(uri)) {
    return <ClipCover uri={uri!} size={size} radius={radius} />;
  }
  return (
    <Image source={uri ? { uri } : undefined} style={{ width: size, height: size, borderRadius: radius, backgroundColor: C.card }}
      contentFit="cover" transition={150} cachePolicy="memory-disk" recyclingKey={uri} />
  );
}

export function TrackRow({ t, onPress, active, glass, onLongPress, right }: { t: Track; onPress: () => void; active?: boolean; glass?: boolean; onLongPress?: () => void; right?: React.ReactNode }) {
  const playable = !t.kind || t.kind === 'song' || t.kind === 'video';
  const ps = usePlayer((s) => ({ isNow: playable && s.queue[s.index]?.id === t.id, playing: s.playing }));
  const isNow = ps.isNow;
  const on = active || isNow;
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress || (playable ? () => openTrackMenu(t) : undefined)} delayLongPress={350}
      style={({ pressed }) => [glass ? st.qpRow : st.row, pressed && { backgroundColor: 'rgba(255,255,255,.06)' }]} accessibilityRole="button" accessibilityLabel={`${t.title}, ${t.artist}`}>
      <View style={glass ? st.coverShadow : undefined}>
        <Cover uri={t.artworkUrl} size={glass ? 50 : 48} radius={t.kind === 'artist' ? 25 : glass ? 9 : 6} />
      </View>
      <View style={[{ flex: 1, minWidth: 0 }, !glass && st.rowText]}>
        <MarqueeGroup>
        <Marquee style={[st.title, on && { color: C.accent }]}>{t.title}</Marquee>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {t.kind === 'video' && <Text style={st.pill}>TELEDYSK</Text>}
          <ResidentMark artist={t.kind === 'artist' ? t.title : t.artist} />
          <Marquee style={st.sub} containerStyle={{ flex: 1 }}>{t.artist}</Marquee>
        </View>
        </MarqueeGroup>
      </View>
      {playable && isDownloaded(t.id) && <DownloadIcon color="#7ee2a8" size={15} />}
      {playable && (isNow && ps.playing ? <Eq on color={C.accent} /> : !!t.durationSec && !glass && <Text style={st.dur}>{fmt(t.durationSec)}</Text>)}
      {right ?? (playable && (
        <Pressable onPress={() => player.addNext(t)} hitSlop={6} accessibilityLabel={`Zagraj następne: ${t.title}`} style={{ width: 34, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <PlusIcon color={C.sub} size={18} />
        </Pressable>
      ))}
    </Pressable>
  );
}

// Boss section title: neon tick on the left, gradient cream -> cover colors with a soft glow.
export function SectionTitle({ children, c1 = C.c1, c2 = C.c2, right }: { children: string; c1?: string; c2?: string; right?: React.ReactNode }) {
  return (
    <View style={st.secHead}>
      <View style={{ ...sh(c1, .9, 6, 0) }}>
        <LinearGradient colors={['#ffe08a', c1, c2]} style={{ width: 4, height: 18, borderRadius: 2 }} />
      </View>
      <Text style={[st.section, { flex: 1 }]} numberOfLines={1}>{children}</Text>
      {right}
    </View>
  );
}

export function Loading() { return <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} />; }

export function ErrorNote({ msg, onRetry }: { msg: string; onRetry?: () => void }) {
  return (
    <View style={{ padding: 24, alignItems: 'center', gap: 12 }}>
      <Text style={{ color: C.sub, textAlign: 'center' }}>{msg}</Text>
      {onRetry && <Pressable onPress={onRetry} style={st.btn}><Text style={st.btnT}>Spróbuj ponownie</Text></Pressable>}
    </View>
  );
}

export const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9, minHeight: 64 },
  rowText: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, paddingBottom: 9, marginBottom: -9 },
  qpRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 12, minHeight: 60 },
  coverShadow: { ...sh('#000', .4, 8, 6) },
  title: { color: C.text, fontSize: 15.5 },
  sub: { color: C.sub, fontSize: 13, marginTop: 2 },
  dur: { color: C.dim, fontSize: 13, fontVariant: ['tabular-nums'] },
  pill: { fontSize: 9.5, letterSpacing: .4, backgroundColor: C.card2, color: C.sub, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, overflow: 'hidden', marginTop: 2 },
  secHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 30, marginBottom: 12, paddingHorizontal: 16 },
  section: { color: C.text, fontSize: 22, fontWeight: '700', letterSpacing: -.2, flexShrink: 1 },
  btn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: C.accent, justifyContent: 'center', alignItems: 'center' },
  btnT: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
