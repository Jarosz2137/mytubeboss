// Teledysk tab. The music video's picture comes over SABR on the signed-in session (the old IOS HLS path
// is refused now), downloaded to a file and played silent; the sound stays with the audio engine, so the
// lock screen, background playback and BEAT keep working. A song (audio track) shows its music video:
// while the clip is on, the engine plays the clip's own audio (videos often have intros and skits, so
// the song's audio would not line up), and the song's file comes back where the clip was when you leave.
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { ActivityIndicator, AppState, Text, View } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { downloadTrack, downloadVideo } from '../engine/download';
import { engine } from '../engine/engine';
import * as player from '../player/player';
import { record } from '../store/log';

let lastVideoTime = 0;
export const videoTime = () => lastVideoTime;

type Src = { uri: string; vid: string; swapAudio?: string };

export function VideoPanel({ id, isVideo, visible = true }: { id: string; startAt?: number; isVideo?: boolean; visible?: boolean }) {
  const [src, setSrc] = useState<Src | null>(null);
  const [err, setErr] = useState('');
  const [mb, setMb] = useState(0);
  useEffect(() => {
    let live = true;
    setSrc(null); setErr(''); setMb(0);
    (async () => {
      const cid = isVideo ? null : await engine.call<string | null>('counterpart', id).catch(() => null);
      const vid = cid || id;
      // The clip's own audio, when the clip is a different upload than the playing song.
      const swapAudio = vid !== id ? (await downloadTrack(vid)).file : undefined;
      const uri = await downloadVideo(vid, (b) => { if (live) setMb(b / 1048576); });
      if (live) setSrc({ uri, vid, swapAudio });
    })().catch((e) => { if (live) setErr(e?.message || String(e)); });
    return () => { live = false; };
  }, [id]);
  if (err) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}><Text style={{ color: 'rgba(255,255,255,.7)', textAlign: 'center' }}>Nie udało się wczytać teledysku.{'\n'}{err.slice(0, 220)}</Text></View>;
  if (!src) return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
      <ActivityIndicator color="#fff" />
      <Text style={{ color: 'rgba(255,255,255,.6)', fontSize: 13 }}>{mb > 0 ? `Pobieram teledysk… ${mb.toFixed(1)} MB` : 'Szukam teledysku…'}</Text>
    </View>
  );
  return <Clip src={src} trackId={id} visible={visible} />;
}

function Clip({ src, trackId, visible }: { src: Src; trackId: string; visible: boolean }) {
  const swapped = useRef(false);

  // Clip's own audio into the engine at the same second (and the song's back on the way out).
  useEffect(() => {
    let gone = false;
    (async () => {
      if (!src.swapAudio) return;
      // The song itself may still be loading (track just switched with the tab open): swap after it.
      for (let i = 0; i < 120 && player.getState().loading && !gone; i++) await new Promise((r) => setTimeout(r, 250));
      const t = player.current();
      if (gone || !t || t.id !== trackId || player.getState().loading) return;
      const pos = DripAudio.getPosition();
      await DripAudio.load(src.swapAudio, { title: t.title, artist: t.artist, album: t.album, artwork: t.artworkUrl });
      if (gone) return;
      swapped.current = true;
      await DripAudio.seek(pos.position);
      // Only now: the load itself can fire a stray end for the replaced file, which must stay a false end.
      setTimeout(() => { if (!gone) player.setClipAudio(true); }, 1500);
      if (pos.playing) await DripAudio.play();
      record(`[video] ${trackId} → clip ${src.vid} audio at ${pos.position.toFixed(1)} s`);
    })().catch((e) => record(`[video] audio swap failed: ${e?.message || e}`));
    return () => {
      gone = true;
      player.setClipAudio(false);
      if (!swapped.current) return;
      const t = player.current();
      const st = player.getState();
      if (!t || t.id !== trackId || st.loading) return; // the queue moved on: the next track is loading anyway
      const pos = DripAudio.getPosition();
      downloadTrack(trackId).then(async (d) => {
        await DripAudio.load(d.file, { title: t.title, artist: t.artist, album: t.album, artwork: t.artworkUrl });
        await DripAudio.seek(Math.min(pos.position, Math.max(0, (t.durationSec || pos.position) - 1)));
        if (pos.playing) await DripAudio.play();
      }).catch(() => {});
    };
  }, []);

  // WORKAROUND(video-session) — docs/WORKAROUNDS.md
  // expo-video shares the app's audio session: whenever one of its players stops or pauses while not
  // making sound, it switches the session to "mix with others", and iOS then drops the app from the lock
  // screen; releasing a player also wipes the lock-screen info. So the picture only exists while it plays
  // (a still frame otherwise), it plays unmuted at volume 0 (counts as sound → no mixing), it is released
  // instead of paused (release doesn't touch the session), and the engine's info is written back after.
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => { const sub = AppState.addEventListener('change', (st) => setActive(st === 'active')); return () => sub.remove(); }, []);
  const awake = active && visible;
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!awake) { setLive(false); return; }
    const i = setInterval(() => { try { setLive(!!DripAudio.getPosition().playing); } catch { /* */ } }, 500);
    try { setLive(!!DripAudio.getPosition().playing); } catch { /* */ }
    return () => clearInterval(i);
  }, [awake]);

  return (
    <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 12 }}>
      <View style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000' }}>
        <Image source={{ uri: `https://i.ytimg.com/vi/${src.vid}/hqdefault.jpg` }} style={{ position: 'absolute', inset: 0 }} contentFit="contain" cachePolicy="memory-disk" />
        {live && <Picture uri={src.uri} />}
      </View>
    </View>
  );
}

function restoreLockScreen() {
  const t = player.current();
  if (!t) return;
  DripAudio.setNowPlaying({ title: t.title, artist: t.artist, album: t.album, artwork: t.artworkUrl })
    .then(() => DripAudio.setRate(player.getState().rate || 1)).catch(() => {});
}

/** The playing picture: created at the engine's second, kept in line with it, released (never paused). */
function Picture({ uri }: { uri: string }) {
  const p = useVideoPlayer(uri, (pl) => {
    pl.volume = 0;
    pl.audioMixingMode = 'doNotMix';
    try { pl.currentTime = DripAudio.getPosition().position; } catch { /* */ }
    pl.play();
  });
  useEffect(() => {
    const i = setInterval(() => {
      try {
        const a = DripAudio.getPosition();
        if (Math.abs(p.currentTime - a.position) > .25) p.currentTime = a.position;
        lastVideoTime = a.position;
      } catch { /* player released */ }
    }, 500);
    return () => { clearInterval(i); setTimeout(restoreLockScreen, 400); setTimeout(restoreLockScreen, 1500); };
  }, [p]);
  const status = useEvent(p, 'statusChange', { status: p.status });
  return (
    <>
      <VideoView player={p} style={{ position: 'absolute', inset: 0 }} nativeControls={false} contentFit="contain" />
      {status?.status === 'error' && <Text style={{ position: 'absolute', bottom: 8, alignSelf: 'center', color: 'rgba(255,255,255,.7)' }}>Nie udało się odtworzyć teledysku.</Text>}
    </>
  );
}
