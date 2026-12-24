// Teledysk tab. The music video's picture comes over SABR on the signed-in session (the old IOS HLS path
// is refused now), downloaded to a file and played silent; the sound stays with the audio engine, so the
// lock screen, background playback and BEAT keep working. A song (audio track) shows its music video:
// while the clip is on, the engine plays the clip's own audio (videos often have intros and skits, so
// the song's audio would not line up), and the song's file comes back where the clip was when you leave.
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Image } from 'expo-image';
import { ActivityIndicator, AppState, Pressable, Text, View } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { downloadTrack, downloadVideo } from '../engine/download';
import { engine } from '../engine/engine';
import * as player from '../player/player';
import { record } from '../store/log';
import { FullIcon, FullVideo } from './FullVideo';
import { tap } from './haptics';

let lastVideoTime = 0;
export const videoTime = () => lastVideoTime;

type Src = { uri: string; vid: string; swapAudio?: string };

// Songs found to have no clip: YouTube serves the still, square cover as their "video".
const noClip = new Set<string>();

/** `art`: what the tab shows for a song without a clip. */
export function VideoPanel({ id, isVideo, isSong, artwork, visible = true, art }: { id: string; isVideo?: boolean; isSong?: boolean; artwork?: string; visible?: boolean; art: ReactNode }) {
  const [src, setSrc] = useState<Src | null>(null);
  const [err, setErr] = useState('');
  const [mb, setMb] = useState(0);
  const [none, setNone] = useState(noClip.has(id));
  const [full, setFull] = useState(false);
  const [pl, setPl] = useState<VideoPlayer | null>(null);
  const [started, setStarted] = useState(false); // the first frame is on screen: the thumbnail under it goes
  useEffect(() => { setStarted(false); }, [pl]);
  const noneFor = useCallback(() => { noClip.add(id); setNone(true); setSrc(null); record(`[video] ${id}: no clip, only the cover`); }, [id]);
  useEffect(() => {
    let live = true;
    setSrc(null); setErr(''); setMb(0); setNone(noClip.has(id));
    if (noClip.has(id)) return;
    (async () => {
      const cid = isVideo ? null : await engine.call<string | null>('counterpart', id).catch(() => null);
      if (!live) return;
      if (!cid && isSong) { setNone(true); return; } // not remembered: the lookup may also have failed
      const vid = cid || id;
      // The clip's own audio, when the clip is a different upload than the playing song.
      const swapAudio = vid !== id ? (await downloadTrack(vid)).file : undefined;
      const uri = await downloadVideo(vid, (b) => { if (live) setMb(b / 1048576); });
      if (live) setSrc({ uri, vid, swapAudio });
    })().catch((e) => { if (live) setErr(e?.message || String(e)); });
    return () => { live = false; };
  }, [id]);

  const picture = err
    ? <View style={mid}><Text style={{ color: 'rgba(255,255,255,.7)', textAlign: 'center', padding: 24 }}>Nie udało się wczytać teledysku.{'\n'}{err.slice(0, 220)}</Text></View>
    : none
      ? <View style={mid}>
          <Image source={artwork ? { uri: artwork } : undefined} blurRadius={40} style={{ position: 'absolute', inset: 0, opacity: .5 }} contentFit="cover" cachePolicy="memory-disk" />
          <Image source={artwork ? { uri: artwork } : undefined} style={{ height: '100%', aspectRatio: 1 }} contentFit="contain" cachePolicy="memory-disk" />
        </View>
      : !src
        ? <View style={[mid, { gap: 10 }]}><ActivityIndicator color="#fff" /><Text style={{ color: 'rgba(255,255,255,.6)', fontSize: 13 }}>{mb > 0 ? `Pobieram teledysk… ${mb.toFixed(1)} MB` : 'Szukam teledysku…'}</Text></View>
        : <>
            {/* hqdefault is 4:3 with black bars above and below: cropped to the 16:9 that is the clip */}
            {!(pl && started) && <View style={mid}><Image source={{ uri: `https://i.ytimg.com/vi/${src.vid}/hqdefault.jpg` }} style={{ width: '100%', aspectRatio: 16 / 9, maxHeight: '100%' }} contentFit="cover" cachePolicy="memory-disk" /></View>}
            {pl && <VideoView player={pl} style={{ position: 'absolute', inset: 0 }} nativeControls={false} contentFit="contain" onFirstFrameRender={() => setStarted(true)} />}
          </>;
  return (
    <>
      {src && !none && <Clip key={src.vid} src={src} trackId={id} visible={visible} onPlayer={setPl} onStill={isVideo ? undefined : noneFor} />}
      {none
        ? <View style={{ flex: 1 }}>{!full && art}<Text pointerEvents="none" style={{ position: 'absolute', top: 0, alignSelf: 'center', color: 'rgba(255,255,255,.6)', fontSize: 13 }}>Ten numer nie ma teledysku</Text></View>
        : (
          <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 12 }}>
            <Pressable onPress={() => { tap(); setFull(true); }} accessibilityLabel="Teledysk na pełnym ekranie" style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000' }}>
              {!full && picture}
              {!err && <View pointerEvents="none" style={{ position: 'absolute', right: 8, bottom: 8, width: 34, height: 34, borderRadius: 10, backgroundColor: 'rgba(0,0,0,.5)', alignItems: 'center', justifyContent: 'center' }}><FullIcon color="#fff" size={19} /></View>}
            </Pressable>
          </View>
        )}
      {full && <FullVideo onClose={() => setFull(false)}>{picture}</FullVideo>}
    </>
  );
}
const mid = { position: 'absolute' as const, inset: 0, alignItems: 'center' as const, justifyContent: 'center' as const };

/** The clip's sound and player; what is seen of it is drawn by VideoPanel, in the tab or on the whole screen. */
function Clip({ src, trackId, visible, onPlayer, onStill }: { src: Src; trackId: string; visible: boolean; onPlayer: (p: VideoPlayer | null) => void; onStill?: () => void }) {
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
      if (pos.playing) await DripAudio.play();
      record(`[video] ${trackId} → clip ${src.vid} audio at ${pos.position.toFixed(1)} s`);
    })().catch((e) => record(`[video] audio swap failed: ${e?.message || e}`));
    return () => {
      gone = true;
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

  return live ? <Picture uri={src.uri} onPlayer={onPlayer} onStill={onStill} /> : null;
}

/** The playing picture: created at the engine's second, kept in line with it, released (never paused). */
function Picture({ uri, onPlayer, onStill }: { uri: string; onPlayer: (p: VideoPlayer | null) => void; onStill?: () => void }) {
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
    return () => { clearInterval(i); setTimeout(player.restoreLockScreen, 400); setTimeout(player.restoreLockScreen, 1500); };
  }, [p]);
  useEffect(() => { onPlayer(p); return () => onPlayer(null); }, [p, onPlayer]);
  // A square picture on a song is its cover, not a clip.
  const { videoTrack } = useEvent(p, 'videoTrackChange', { videoTrack: p.videoTrack });
  const size = videoTrack?.size, still = !!size?.height && Math.abs(size.width / size.height - 1) < .12;
  useEffect(() => { if (still) onStill?.(); }, [still, onStill]);
  const { status, error } = useEvent(p, 'statusChange', { status: p.status });
  useEffect(() => { if (status === 'error') record(`[video] ${uri.split('/').pop()}: ${error?.message || 'error'}`, true); }, [status, error, uri]);
  return null;
}
