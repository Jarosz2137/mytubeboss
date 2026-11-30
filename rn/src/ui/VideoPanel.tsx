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

export function VideoPanel({ id, startAt }: { id: string; startAt: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    setUrl(null); setErr('');
    engine.call<string>('hlsUrl', id).then((u) => live && setUrl(u)).catch((e) => live && setErr(e?.message || String(e)));
    return () => { live = false; };
  }, [id]);
  if (err) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}><Text style={{ color: 'rgba(255,255,255,.7)', textAlign: 'center' }}>Nie ma teledysku do tego utworu.{'\n'}{err}</Text></View>;
  if (!url) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" /></View>;
  return <Video url={url} startAt={startAt} />;
}

function Video({ url, startAt }: { url: string; startAt: number }) {
  const p = useVideoPlayer(url, (pl) => {
    pl.timeUpdateEventInterval = 0.5;
    pl.staysActiveInBackground = true;
    pl.currentTime = startAt;
    void DripAudio.pause();
    pl.play();
  });
  const time = useEvent(p, 'timeUpdate', { currentTime: startAt, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });
  useEffect(() => { lastVideoTime = time?.currentTime ?? lastVideoTime; }, [time?.currentTime]);
  useEffect(() => () => { void player.seek(lastVideoTime); }, []);
  return (
    <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 12 }}>
      <VideoView player={p} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000' }}
        nativeControls allowsPictureInPicture startsPictureInPictureAutomatically contentFit="contain" />
    </View>
  );
}
