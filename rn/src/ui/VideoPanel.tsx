// Video mode like Boss: the song's music video (HLS) in place of the cover, native controls,
// picture-in-picture and fullscreen. Starts where the audio was; going back to audio continues
// from the video's position.
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { engine } from '../engine/engine';
import * as player from '../player/player';

let lastVideoTime = 0;
export const videoTime = () => lastVideoTime;

type Src = { url: string; headers: Record<string, string>; kind: 'hls' | 'mp4' };
export function VideoPanel({ id, startAt, isVideo }: { id: string; startAt: number; isVideo?: boolean }) {
  const [src, setSrc] = useState<Src | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    setSrc(null); setErr('');
    engine.call<Src>('videoSource', id, isVideo).then((u) => live && setSrc(u)).catch((e) => live && setErr(e?.message || String(e)));
    return () => { live = false; };
  }, [id]);
  if (err) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}><Text style={{ color: 'rgba(255,255,255,.7)', textAlign: 'center' }}>Nie ma teledysku do tego utworu.{'\n'}{err}</Text></View>;
  if (!src) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View>;
  return <Video src={src} startAt={startAt} />;
}

// The clip player exists only while the Teledysk tab shows a clip and is released when it goes.
// It never takes the lock screen: Now Playing and the remote controls stay with the audio engine,
// and the track's info is put back when the clip closes.
function Video({ src, startAt }: { src: Src; startAt: number }) {
  const p = useVideoPlayer({ uri: src.url, headers: src.headers }, (pl) => {
    pl.timeUpdateEventInterval = 0.5;
    pl.showNowPlayingNotification = false;
    pl.staysActiveInBackground = true;
    pl.currentTime = startAt;
    void DripAudio.pause();
    pl.play();
  });
  const time = useEvent(p, 'timeUpdate', { currentTime: startAt, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });
  useEffect(() => { lastVideoTime = time?.currentTime ?? lastVideoTime; }, [time?.currentTime]);
  useEffect(() => () => {
    void player.seek(lastVideoTime);
    const t = player.current();
    if (t) void DripAudio.setNowPlaying({ title: t.title, artist: t.artist, album: t.album, artwork: t.artworkUrl }).then(() => DripAudio.setRate(player.getState().rate)).catch(() => {});
  }, []);
  return (
    <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 12 }}>
      <VideoView player={p} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000' }}
        nativeControls allowsPictureInPicture startsPictureInPictureAutomatically contentFit="contain" />
    </View>
  );
}
