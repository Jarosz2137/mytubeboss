// Lyrics panel (Boss LyricsPanel): LRCLIB through the engine; synced lines follow the song, tap a line to jump.
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { engine } from '../engine/engine';
import * as player from '../player/player';
import type { Track } from '../sources/MusicSource';
import { Loading } from './bits';

type Ly = { synced: boolean; lines: { t?: number; text: string }[]; source: string } | null;
const cache = new Map<string, Ly>();

export function Lyrics({ t, position, accent }: { t: Track; position: number; accent: string }) {
  const [ly, setLy] = useState<Ly | undefined>(cache.get(t.id));
  const box = useRef<any>(null);
  const ys = useRef<number[]>([]);
  const [h, setH] = useState(400);
  useEffect(() => {
    if (cache.has(t.id)) { setLy(cache.get(t.id)); return; }
    setLy(undefined);
    let live = true;
    engine.call<Ly>('lyrics', { id: t.id, title: t.title, subtitle: t.artist, duration: t.durationSec || 0 })
      .then((r) => { cache.set(t.id, r); if (live) setLy(r); }).catch(() => live && setLy(null));
    return () => { live = false; };
  }, [t.id]);
  let cur = -1;
  if (ly?.synced) for (let i = 0; i < ly.lines.length; i++) { if ((ly.lines[i].t ?? 0) <= position + .25) cur = i; else break; }
  useEffect(() => { if (cur >= 0 && ys.current[cur] != null) box.current?.scrollTo({ y: Math.max(0, ys.current[cur] - h * .38), animated: true }); }, [cur, h]);
  return (
    <ScrollView ref={box} onLayout={(e) => setH(e.nativeEvent.layout.height)} style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 24 }} showsVerticalScrollIndicator={false}>
      {ly === undefined && <Loading />}
      {ly === null && <Text style={{ color: 'rgba(255,255,255,.6)', fontSize: 16, textAlign: 'center', marginTop: 40 }}>Nie znalazłem tekstu do tego utworu.</Text>}
      {ly?.lines.map((l, i) => {
        const on = ly.synced && i === cur, past = ly.synced && i < cur;
        return (
          <Pressable key={i} disabled={!ly.synced} onPress={() => l.t != null && void player.seek(l.t)} onLayout={(e) => { ys.current[i] = e.nativeEvent.layout.y; }}>
            <Text style={{ fontSize: ly.synced ? 24 : 18, lineHeight: ly.synced ? 31 : 26, fontWeight: '800', marginVertical: 6, letterSpacing: -.3,
              color: !ly.synced ? 'rgba(255,255,255,.85)' : on ? '#fff' : past ? 'rgba(255,255,255,.32)' : 'rgba(255,255,255,.45)',
              textShadowColor: on ? accent : 'transparent', textShadowRadius: on ? 14 : 0 }}>{l.text || '♪'}</Text>
          </Pressable>
        );
      })}
      {ly && <View style={{ marginTop: 18 }}><Text style={{ color: 'rgba(255,255,255,.45)', fontSize: 12 }}>Tekst: {ly.source}{ly.synced ? ' · zsynchronizowany' : ''}</Text></View>}
    </ScrollView>
  );
}
