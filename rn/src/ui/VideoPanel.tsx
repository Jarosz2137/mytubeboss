// Teledysk tab. The music video's picture comes over SABR on the signed-in session (the old IOS HLS path
// is refused now), written to a file and played silent while the rest still comes; the sound stays with the audio engine, so the
// lock screen, background playback and BEAT keep working. A song (audio track) shows its music video:
// while the clip is on, the engine plays the clip's own audio (videos often have intros and skits, so
// the song's audio would not line up), and the song's file comes back where the clip was when you leave.
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Image } from 'expo-image';
import { ActivityIndicator, AppState, Pressable, Text, View } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { clipBest, openClip, type Feed, type Reel } from '../engine/clip';
import { downloadTrack } from '../engine/download';
import { engine } from '../engine/engine';
import * as player from '../player/player';
import { av1Failed, useClipPrefs, wantAv1 } from '../store/clipPrefs';
import { record } from '../store/log';
import { FullIcon, FullVideo } from './FullVideo';
import { tap } from './haptics';

let lastVideoTime = 0;
export const videoTime = () => lastVideoTime;

type Src = { vid: string; swapAudio?: string };
type View_ = { uri: string; p: VideoPlayer };
// A file that ends mid-clip did not play on this phone: from then on whole clips only.
let partsPlay = true;

// Songs found to have no clip: YouTube serves the still, square cover as their "video".
const noClip = new Set<string>();

/** `art`: what the tab shows for a song without a clip. */
export function VideoPanel({ id, isVideo, isSong, artwork, visible = true, art }: { id: string; isVideo?: boolean; isSong?: boolean; artwork?: string; visible?: boolean; art: ReactNode }) {
  const [src, setSrc] = useState<Src | null>(null);
  const [vid, setVid] = useState('');
  const [feed, setFeed] = useState<Feed | null>(null);
  const [err, setErr] = useState('');
  const [wait, setWait] = useState(''); // what is still missing: shown over the picture
  const [none, setNone] = useState(noClip.has(id));
  const [full, setFull] = useState(false);
  const { q, fill, noAv1 } = useClipPrefs();
  // The players of the clip, the newest last. A longer piece of the file is a new player: it lies invisible on top
  // of the old one until its first frame, so the change can't be seen.
  const [views, setViews] = useState<View_[]>([]);
  const [shown, setShown] = useState('');
  const [size, setSize] = useState(0); // of the picture that really plays, as YouTube names it (1080 = 1080p)
  const onPlayer = useCallback((uri: string, p: VideoPlayer | null) => setViews((v) => [...v.filter((x) => x.uri !== uri), ...(p ? [{ uri, p }] : [])]), []);
  const noneFor = useCallback(() => { noClip.add(id); setNone(true); setSrc(null); record(`[video] ${id}: no clip, only the cover`); }, [id]);
  useEffect(() => {
    let live = true;
    setSrc(null); setVid(''); setErr(''); setWait('Szukam teledysku…'); setShown(''); setSize(0); setNone(noClip.has(id));
    if (noClip.has(id)) return;
    (async () => {
      const cid = isVideo ? null : await engine.call<string | null>('counterpart', id).catch(() => null);
      if (!live) return;
      if (!cid && isSong) { setNone(true); return; } // not remembered: the lookup may also have failed
      const vid = cid || id;
      // The clip's own audio, when the clip is a different upload than the playing song.
      setVid(vid); // the picture starts coming in the meantime
      const swapAudio = vid !== id ? (await downloadTrack(vid)).file : undefined;
      if (live) setSrc({ vid, swapAudio });
    })().catch((e) => { if (live) setErr(e?.message || String(e)); });
    return () => { live = false; };
  }, [id]);
  // Another quality: the picture comes anew, the sound and the picture on screen go on meanwhile.
  useEffect(() => {
    if (!vid) return;
    const f = openClip(vid, q);
    setErr(''); setFeed(f);
    return () => { f.close(); setFeed(null); };
  }, [vid, q, noAv1]);

  const on = views.some((v) => v.uri === shown);
  const picture = err
    ? <View style={mid}><Text style={{ color: 'rgba(255,255,255,.7)', textAlign: 'center', padding: 24 }}>Nie udało się wczytać teledysku.{'\n'}{err.slice(0, 220)}</Text></View>
    : none
      ? <View style={mid}>
          <Image source={artwork ? { uri: artwork } : undefined} blurRadius={40} style={{ position: 'absolute', inset: 0, opacity: .5 }} contentFit="cover" cachePolicy="memory-disk" />
          <Image source={artwork ? { uri: artwork } : undefined} style={{ height: '100%', aspectRatio: 1 }} contentFit="contain" cachePolicy="memory-disk" />
        </View>
      : <>
            {/* hqdefault is 4:3 with black bars above and below: cropped to the 16:9 that is the clip */}
            {src && !on && <View style={mid}><Image source={{ uri: `https://i.ytimg.com/vi/${src.vid}/hqdefault.jpg` }} style={{ width: '100%', aspectRatio: 16 / 9, maxHeight: '100%' }} contentFit="cover" cachePolicy="memory-disk" /></View>}
            {views.map((v) => (
              <VideoView key={v.uri} player={v.p} style={{ position: 'absolute', inset: 0, opacity: v.uri === shown || v !== views[views.length - 1] ? 1 : .01 }} nativeControls={false} contentFit={full && fill ? 'cover' : 'contain'} onFirstFrameRender={() => setShown(v.uri)} />
            ))}
            {!!wait && <View pointerEvents="none" style={mid}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 14, borderRadius: 12, backgroundColor: 'rgba(0,0,0,.6)' }}><ActivityIndicator color="#fff" /><Text style={{ color: '#fff', fontSize: 13, fontVariant: ['tabular-nums'] }}>{wait}</Text></View></View>}
          </>;
  return (
    <>
      {src && !none && <Clip key={src.vid} src={src} feed={feed} trackId={id} visible={visible} shown={shown} onPlayer={onPlayer} onSize={setSize} onWait={setWait} onError={setErr} onStill={isVideo ? undefined : noneFor} />}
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
      {full && <FullVideo onClose={() => setFull(false)} height={none ? 0 : size} best={clipBest(vid)}>{picture}</FullVideo>}
    </>
  );
}
const mid = { position: 'absolute' as const, inset: 0, alignItems: 'center' as const, justifyContent: 'center' as const };

/** The clip's sound and player; what is seen of it is drawn by VideoPanel, in the tab or on the whole screen. */
function Clip({ src, feed, trackId, visible, shown, onPlayer, onSize, onWait, onError, onStill }: { src: Src; feed: Feed | null; trackId: string; visible: boolean; shown: string; onPlayer: OnPlayer; onSize: (p: number) => void; onWait: (s: string) => void; onError: (s: string) => void; onStill?: () => void }) {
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

  // Pieces of the clip: the first one as soon as a few seconds are there, a longer one before it runs out, the whole
  // file once it is whole.
  const [reels, setReels] = useState<(Reel & { from: Feed })[]>([]);
  const reelsNow = useRef(reels);
  reelsNow.current = reels;
  useEffect(() => {
    if (!live) { setReels([]); onWait(''); return; }
    if (!feed) return;
    const look = () => {
      let pos = 0;
      try { pos = DripAudio.getPosition().position; } catch { return; }
      const list = reelsNow.current, last = list[list.length - 1];
      if (feed.err) { if (!last) onError(feed.err); return; }
      const same = last?.from === feed;
      const short = !last || !same || (last.until !== Infinity && (feed.done || pos > last.until - 6));
      if (short && (feed.done || (partsPlay && feed.until > Math.max(pos, last && same ? last.until : 0) + 4))) {
        const r = feed.take();
        if (r) { setReels([...list.slice(-1).filter((x) => x.uri !== r.uri), { ...r, from: feed }]); onWait(''); return; }
      }
      const dry = !last || (last.until !== Infinity && pos > last.until - .3);
      onWait(dry ? (feed.bytes ? `Doładowuję… ${(feed.bytes / 1048576).toFixed(1)} MB` : 'Ładuję teledysk…') : '');
    };
    look();
    const i = setInterval(look, 400);
    return () => clearInterval(i);
  }, [live, feed, onWait, onError]);
  // The newer piece is on screen: the one under it goes.
  useEffect(() => { setReels((l) => { const i = l.findIndex((r) => r.uri === shown); return i > 0 ? l.slice(i) : l; }); }, [shown]);
  const failed = useCallback((r: Reel, why: string) => {
    // The new format first: without it everything is fetched again in the old one.
    const f = reelsNow.current.find((x) => x.uri === r.uri)?.from;
    if (f?.av1 && wantAv1()) { setReels((l) => l.filter((x) => x.uri !== r.uri)); av1Failed(why); return; }
    if (f?.av1) { setReels((l) => l.filter((x) => x.uri !== r.uri)); return; }
    if (r.until === Infinity) { onError(why); return; }
    partsPlay = false;
    record(`[video] a piece up to ${r.until.toFixed(1)} s does not play (${why}): whole clips from now on`, true);
    setReels((l) => l.filter((x) => x.uri !== r.uri));
  }, [onError]);

  // A format the phone can't decode may also just stay black, without an error.
  const newest = reels[reels.length - 1];
  useEffect(() => {
    if (!newest?.from.av1 || shown === newest.uri) return;
    const i = setTimeout(() => failed(newest, 'no picture in 7 s'), 7000);
    return () => clearTimeout(i);
  }, [newest, shown, failed]);

  return <>{live && reels.map((r) => <Picture key={r.uri} reel={r} onPlayer={onPlayer} onSize={onSize} onError={failed} onStill={onStill} />)}</>;
}
type OnPlayer = (uri: string, p: VideoPlayer | null) => void;

/** The playing picture: created at the engine's second, kept in line with it, released (never paused). */
function Picture({ reel, onPlayer, onSize, onError, onStill }: { reel: Reel; onPlayer: OnPlayer; onSize: (p: number) => void; onError: (r: Reel, why: string) => void; onStill?: () => void }) {
  const { uri, until } = reel;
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
        if (a.position < until - .3 && Math.abs(p.currentTime - a.position) > .25) p.currentTime = a.position;
        lastVideoTime = a.position;
      } catch { /* player released */ }
    }, 500);
    return () => { clearInterval(i); setTimeout(player.restoreLockScreen, 400); setTimeout(player.restoreLockScreen, 1500); };
  }, [p, until]);
  useEffect(() => { onPlayer(uri, p); return () => onPlayer(uri, null); }, [uri, p, onPlayer]);
  // A square picture on a song is its cover, not a clip.
  const { videoTrack } = useEvent(p, 'videoTrackChange', { videoTrack: p.videoTrack });
  const size = videoTrack?.size, still = !!size?.height && Math.abs(size.width / size.height - 1) < .12;
  useEffect(() => { if (still) onStill?.(); }, [still, onStill]);
  const w = size?.width || 0, h = size?.height || 0;
  useEffect(() => { if (w && h) onSize(w >= h ? Math.max(h, Math.round(w * 9 / 16)) : w); }, [w, h, onSize]);
  const { status, error } = useEvent(p, 'statusChange', { status: p.status });
  useEffect(() => { if (status === 'error') onError(reel, error?.message || 'error'); }, [status, error, reel, onError]);
  return null;
}
