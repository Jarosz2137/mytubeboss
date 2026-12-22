// Boss Visualizer (".viz.wave"): 41 thin bars growing from the middle line, bass in the centre and
// highs to the sides, smoothed, tinted by the cover. Drawn by Skia on the UI thread; JS only hands
// over the 8 band levels 30x a second.
import { Canvas, Picture, Skia, vec, type SkPicture } from '@shopify/react-native-skia';

import { emptyPicture } from './emptyPicture';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { skiaStats, visualFrameMs } from './skiaStats';
import { loopOn } from '../store/prof';

import { levels, useKick } from './kick';

const N = 41;
export function Wave({ width, playing, c1, c2 }: { width: number; playing: boolean; c1: string; c2: string }) {
  const H = 34;
  const lv = useSharedValue<number[]>([0, 0, 0, 0, 0, 0, 0, 0]);
  const lvl = useSharedValue<number[]>(new Array(N).fill(.08));
  const play = useSharedValue(playing);
  const cols = useSharedValue([c1, c2]);
  const empty = emptyPicture();
  const pic = useSharedValue<SkPicture>(empty);
  const k = useKick();
  useEffect(() => { play.value = playing; }, [playing]);
  useEffect(() => { cols.value = [c1, c2]; }, [c1, c2]);
  useEffect(() => {
    if (!playing) return;
    k.start();
    const i = setInterval(() => { if (AppState.currentState === 'active') lv.value = levels.slice(); }, 33);
    const off = loopOn('wave.levels30Hz');
    return () => { clearInterval(i); k.stop(); off(); };
  }, [playing]);
  useEffect(() => loopOn('wave.frameCallback'), []);
  const lastT = useSharedValue(0);
  const prevPic = useSharedValue<SkPicture | null>(null);
  const own = useSharedValue(false);
  useFrameCallback((f) => {
    'worklet';
    if (f.timestamp - lastT.value < visualFrameMs.value - 1) return; // 30 fps cap (see Scene)
    lastT.value = f.timestamp;
    const now = f.timestamp, L = lv.value, p = play.value, cur = lvl.value, mid = (N - 1) / 2;
    let moving = false;
    const next = cur.slice();
    for (let j = 0; j < N; j++) {
      const d = Math.abs(j - mid) / mid;
      let target = .08 + .04 * Math.sin(now / 700 + j * .5);
      const pos = d * 7, a = Math.floor(pos), fr = pos - a;
      const v = (L[a] || 0) * (1 - fr) + (L[Math.min(7, a + 1)] || 0) * fr;
      if (v > 0) target = Math.max(.08, v * (1 - d * .35));
      next[j] = p ? cur[j] + (target - cur[j]) * (target > cur[j] ? .3 : .07) : cur[j] + (.08 - cur[j]) * .1;
      if (Math.abs(next[j] - cur[j]) > .002) moving = true;
    }
    if (!moving && !p) return;
    lvl.value = next;
    const t0 = Date.now();
    const rec = Skia.PictureRecorder();
    const c = rec.beginRecording(Skia.XYWHRect(0, 0, width, H));
    const paint = Skia.Paint(); paint.setAntiAlias(true);
    const shader = Skia.Shader.MakeLinearGradient(vec(0, 0), vec(0, H), [Skia.Color(cols.value[0]), Skia.Color(cols.value[0]), Skia.Color(cols.value[1])], [0, .5, 1], 0);
    paint.setShader(shader);
    const step = (width - 3) / (N - 1);
    for (let j = 0; j < N; j++) {
      const h = Math.max(2, next[j] * H);
      c.drawRRect(Skia.RRectXY(Skia.XYWHRect(j * step, (H - h) / 2, 3, h), 1.5, 1.5), paint);
    }
    const old = pic.value;
    pic.value = rec.finishRecordingAsPicture();
    paint.dispose?.(); shader.dispose?.(); rec.dispose?.();
    prevPic.value?.dispose?.();
    prevPic.value = own.value ? old : null; // never the shared empty picture (see Scene)
    own.value = true;
    skiaStats.value = { frames: skiaStats.value.frames + 1, ms: skiaStats.value.ms + (Date.now() - t0) };
  }, true);
  return <Canvas style={{ width, height: H, marginTop: 14 }}><Picture picture={pic} /></Canvas>;
}
