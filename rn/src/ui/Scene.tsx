// Boss background scenes, drawn with Skia on the UI thread (no JS work per frame, no WebView canvas).
// Same rules as Boss: the scene is picked per song; particle scenes (rain, storm, drip, dots) let the
// drops in flight finish on pause and come back gradually on play; geometric ones freeze. With Beat on,
// band levels from the native audio engine make them pulse.
import { Canvas, Picture, Skia, type SkCanvas, type SkPaint, type SkPicture } from '@shopify/react-native-skia';

import { emptyPicture } from './emptyPicture';
import { useEffect } from 'react';
import { AppState, StyleSheet } from 'react-native';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { skiaStats, visualFrameMs } from './skiaStats';
import { loopOn } from '../store/prof';

import { levels, useKick } from './kick';

// 'grid' stays out of the rotation, like in Boss.
export const SCENES = ['drip', 'rings', 'tunnel', 'hex', 'dots', 'prism', 'rain', 'storm'] as const;
export type SceneKind = (typeof SCENES)[number];
const WEATHER: SceneKind[] = ['rain', 'storm'];
const DRY = SCENES.filter((k) => !WEATHER.includes(k));
// Rain and storm only where they fit: a calm song (known tempo up to 100 BPM) and a cover whose colours go
// with blue water (blue/cyan, or near-grey). Everything else picks from the other scenes. Per song, stable.
export function sceneFor(id = '', weather = false): SceneKind {
  let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pool = weather ? WEATHER : DRY;
  return pool[h % pool.length];
}
const hsv = (hex: string) => {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16); if (Number.isNaN(n)) return null;
  const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const hue = !d ? 0 : mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  return { h: (hue + 360) % 360, s: mx ? d / mx : 0 };
};
export function weatherFits(bpm: number | null | undefined, colors: string[]): boolean {
  if (!bpm || bpm > 100) return false;
  const fit = colors.filter((c) => { const x = hsv(c); return !!x && (x.s < .15 || (x.h >= 180 && x.h <= 260)); }).length;
  return fit >= Math.ceil(colors.length / 2);
}

const rnd = (i: number, n: number, a: number, b: number) => { const x = Math.sin(i * a + n * b) * 43758.5453; return x - Math.floor(x); };
const RAIN = Array.from({ length: 44 }, (_, i) => ({ x: (rnd(i, 1, 57.31, 21.73) - .5) * 1.15, z: rnd(i, 2, 57.31, 21.73), period: 1.4 + rnd(i, 3, 57.31, 21.73) * 1.2, offset: rnd(i, 4, 57.31, 21.73) * 3 }));
const DRIPS = Array.from({ length: 9 }, (_, i) => ({ x: (rnd(i, 1, 91.17, 13.37) - .5) * .9, y: -.42 + rnd(i, 2, 91.17, 13.37) * 1.05, period: 3.2 + rnd(i, 3, 91.17, 13.37) * 1.8, offset: rnd(i, 4, 91.17, 13.37) * 5 }));
const STARS = Array.from({ length: 46 }, (_, i) => ({ angle: rnd(i, 1, 12.9898, 78.233) * 360, duration: 2.2 + rnd(i, 2, 12.9898, 78.233) * 2.6, offset: rnd(i, 3, 12.9898, 78.233) * 4, size: 2 + rnd(i, 4, 12.9898, 78.233) * 3 }));
const HEX = [[0, -80], [69, -40], [69, 40], [0, 80], [-69, 40], [-69, -40]];
const TRI = [[0, -70], [61, 35], [-61, 35]];
const WIND: Record<string, number> = { rain: 2.7, storm: 2.7, drip: 5.2, dots: 5 };
// Rain and storm keep one natural colour (cool grey-blue water, white lightning) whatever the cover's colour.
const RAIN_COLOR = '#c6d2df';

// A scene opens as if it had been running for a while: particle scenes let only drops begun after the start
// through, so a freshly opened player (or one back from the background) had an empty backdrop for seconds.
const HEAD = 20;
type St = { started: boolean; elapsed: number; resumeAt: number; pauseAt: number; wasPlaying: boolean; drawn: boolean; kick: number; bass: number; mid: number; lastBolt: number;
  bolt: { pts: number[][]; fork: number[][]; t: number } | null };

function drawScene(bin: { dispose?: () => void }[], c: SkCanvas, kind: string, s: St, w: number, h: number, color: string, color2: string, reactive: boolean, high: number, playing: boolean, dt: number) {
  'worklet';
  // Every Skia object made for this frame goes in `bin` and is freed right after recording:
  // left to the GC, ~60 paints/paths a frame piled up as native memory.
  const keep = <T,>(o: T): T => { bin.push(o as any); return o; };
  const stroke = (col: string, alpha: number, width: number): SkPaint => {
    const p = keep(Skia.Paint()); p.setAntiAlias(true); p.setStyle(1); p.setStrokeJoin(1); p.setColor(Skia.Color(col)); p.setAlphaf(Math.max(0, Math.min(1, alpha))); p.setStrokeWidth(width); return p;
  };
  const fill = (col: string, alpha: number, blur = 0): SkPaint => {
    const p = keep(Skia.Paint()); p.setAntiAlias(true); p.setColor(Skia.Color(col)); p.setAlphaf(Math.max(0, Math.min(1, alpha)));
    if (blur) p.setMaskFilter(keep(Skia.MaskFilter.MakeBlur(0, blur, true))); return p;
  };
  const visible = (offset: number, period: number, rank: number) => {
    const start = Math.floor((s.elapsed + offset) / period) * period - offset;
    return start >= s.resumeAt + rank * 2 && start <= s.pauseAt;
  };
  const poly = (pts: number[][], scale: number, angleDeg: number, alpha: number, width: number, col: string) => {
    c.save(); c.rotate(angleDeg, 0, 0); c.scale(scale, scale);
    const b = keep(Skia.PathBuilder.Make());
    pts.forEach(([x, y], i) => (i ? b.lineTo(x, y) : b.moveTo(x, y))); b.close();
    c.drawPath(keep(b.build()), stroke(col, alpha, width / scale)); c.restore();
  };
  const unit = Math.max(w, h) * 1.15 / 200;
  const kick = s.kick, bass = s.bass, mid = s.mid, el = s.elapsed;
  const pulse = kind === 'hex' ? 1 + (bass * .14 + kick * .1) : kind === 'prism' ? 1 + (mid * .18 + kick * .1) : 1 + kick * .06;
  const lit = reactive ? .65 + kick * .35 : 1;
  c.save();
  c.translate(w / 2, h * .38);
  if (kind === 'hex' || kind === 'prism' || kind === 'tunnel') {
    c.scale(unit * pulse, unit * pulse);
    if (kind === 'hex') {
      for (let i = 0; i < 5; i++) { const sc = .25 + i * .22; poly(HEX, sc, el * 360 / (30 + i * 6) * (i % 2 ? -1 : 1), .5 * lit, (reactive ? 1 : .6) * sc, color); }
    } else if (kind === 'prism') {
      for (let i = 0; i < 6; i++) { const ph = (1 - Math.cos((el + i * 1.4) * 2 * Math.PI / 14)) / 2, sc = .3 + i * .2; poly(TRI, sc, i * 20 + ph * 60, (.5 + .05 * ph) * lit, (reactive ? 1 : .6) * sc, color2); }
    } else {
      const N = 9, turn = el * 4 + mid * 7;
      for (let i = 0; i < N; i++) {
        const p = (el / 9 + i / N) % 1, sc = .03 * Math.pow(40, p);
        c.save(); c.rotate(turn, 0, 0); c.scale(sc, sc);
        c.drawRRect(Skia.RRectXY(Skia.XYWHRect(-60, -60, 120, 120), 10, 10), stroke(color, .8 * Math.min(p / .12, (1 - p) / .25, 1), (1.2 + 3 * p) / (unit * pulse * sc)));
        c.restore();
      }
    }
  } else if (kind === 'rings') {
    const scale = reactive ? 1 + bass * .2 + kick * .15 : 1;
    for (let i = 0; i < 6; i++) {
      const p = ((el + i) % 6) / 6, sc = .05 + .95 * p;
      c.drawCircle(0, 0, Math.max(w, h) * .525 * sc * scale, stroke(color, .75 * Math.min(p / .12, (1 - p) / .88), (1.5 + 2 * sc) * scale));
    }
  } else if (kind === 'drip') {
    const R = Math.max(w, h) * .2 * (reactive ? 1 + bass * .25 + kick * .3 : 1);
    for (let i = 0; i < DRIPS.length; i++) {
      const d = DRIPS[i];
      if (!visible(d.offset, d.period, i / DRIPS.length)) continue;
      const p = ((el + d.offset) % d.period) / d.period, cx = d.x * w, cy = d.y * h;
      if (p < .16) { const f = p / .16, sz = 9 - 6 * f; c.drawCircle(cx, cy, sz * 1.6, fill(color, Math.min(1, f * 3) * .9, sz)); continue; }
      const q = (p - .16) / .84;
      for (let k = 0; k < 3; k++) {
        const t = q - k * .13; if (t <= 0) continue;
        const rx = R * t;
        c.drawOval(Skia.XYWHRect(cx - rx, cy - rx * .42, rx * 2, rx * .84), stroke(color, Math.max(0, .95 * (1 - t)) * (reactive ? Math.min(1, .75 + kick * .5) : .85), .8 + 2.4 * (1 - t)));
      }
    }
  } else if (kind === 'rain' || kind === 'storm') {
    const top = -h * .48, boost = reactive ? 1 + bass * .3 + kick * .4 : 1;
    for (let i = 0; i < RAIN.length; i++) {
      const d = RAIN[i];
      if (!visible(d.offset, d.period, i / RAIN.length)) continue;
      const p = ((el + d.offset) % d.period) / d.period, depth = .35 + .65 * d.z, floor = h * (.25 + .32 * d.z), x = d.x * w;
      if (p < .72) {
        const f = p / .72, y = top + (floor - top) * f, len = 26 + 30 * depth;
        const pb = keep(Skia.PathBuilder.Make()); pb.moveTo(x + len * .18, y - len); pb.lineTo(x, y);
        c.drawPath(keep(pb.build()), stroke(color, .75 * depth, 1 + 1.1 * depth)); continue;
      }
      const q = (p - .72) / .28, rx = (8 + 36 * q) * depth * boost;
      c.drawOval(Skia.XYWHRect(x - rx, floor - rx * .28, rx * 2, rx * .56), stroke(color, Math.max(0, .95 * (1 - q)) * depth * (reactive ? Math.min(1, .75 + kick * .5) : .85), .9 + 1.8 * (1 - q) * depth));
    }
    if (kind === 'storm') {
      const strike = reactive ? kick > .72 : Math.floor(el / 7) !== Math.floor((el - dt) / 7);
      if (strike && playing && el - s.lastBolt > 1.5) {
        s.lastBolt = el;
        const pts: number[][] = []; let bx = (Math.random() - .5) * w * .8, by = -h * .48;
        const end = h * (.12 + Math.random() * .2);
        while (by < end) { pts.push([bx, by]); by += h * (.02 + Math.random() * .025); bx += (Math.random() - .5) * w * .12; }
        pts.push([bx, end]);
        const k = 2 + Math.floor(Math.random() * Math.max(1, pts.length - 3));
        const fork = [pts[Math.min(k, pts.length - 1)]]; let fx = fork[0][0], fy = fork[0][1];
        for (let j = 0; j < 4; j++) { fx += (Math.random() - .3) * w * .07; fy += h * .035; fork.push([fx, fy]); }
        s.bolt = { pts, fork, t: el };
      }
      if (s.bolt) {
        const age = el - s.bolt.t;
        if (age > .4) s.bolt = null;
        else {
          const a = 1 - age / .4;
          c.drawRect(Skia.XYWHRect(-w, -h, w * 2, h * 2), fill(color, .12 * Math.max(0, 1 - age / .15)));
          const lines: [number[][], number][] = [[s.bolt.pts, 2.6], [s.bolt.fork, 1.4]];
          for (const [line, width] of lines) {
            const pb = keep(Skia.PathBuilder.Make()); line.forEach(([x, y], i) => (i ? pb.lineTo(x, y) : pb.moveTo(x, y)));
            const path = keep(pb.build());
            c.drawPath(path, stroke(color, a * .35, width * 4));
            c.drawPath(path, stroke('#ffffff', a, width));
          }
        }
      }
    }
  } else if (kind === 'dots') {
    const scale = reactive ? 1 + bass * .25 + kick * .2 : 1, vmax = Math.max(w, h);
    for (let i = 0; i < STARS.length; i++) {
      const st = STARS[i];
      if (!visible(st.offset, st.duration, i / STARS.length)) continue;
      const p = ((el + st.offset) % st.duration) / st.duration, q = p * p;
      const dist = vmax * (.04 + .71 * q) * scale, sx = st.size * (.3 + 4.7 * q), sy = st.size * (.3 + .9 * q);
      const alpha = Math.min(1, p / .15) * (reactive ? Math.min(1, .75 + high * .25 + kick * .3) : 1);
      c.save(); c.rotate(st.angle, 0, 0); c.translate(dist, 0);
      c.drawOval(Skia.XYWHRect(-sx * 1.5, -sy * 1.5, sx * 3, sy * 3), fill(color, alpha * .55, Math.max(1, sy)));
      c.drawOval(Skia.XYWHRect(-sx / 2, -sy / 2, sx, sy), fill(color, alpha));
      c.restore();
    }
  }
  c.restore();
}

export function Scene({ id, playing, beat, motion = 1, color, color2, width, height, weather: weatherOk = false }: { id: string; playing: boolean; beat: boolean; motion?: number; color: string; color2: string; width: number; height: number; weather?: boolean }) {
  const kind = sceneFor(id, weatherOk);
  const weather = kind === 'rain' || kind === 'storm' || kind === 'drip' || kind === 'dots';
  const wind = WIND[kind] || 0;
  const natural = kind === 'rain' || kind === 'storm';
  const empty = emptyPicture();
  const pic = useSharedValue<SkPicture>(empty);
  const st = useSharedValue<St>({ started: false, elapsed: HEAD, resumeAt: HEAD, pauseAt: -1e9, wasPlaying: false, drawn: false, kick: 0, bass: 0, mid: 0, lastBolt: -9, bolt: null });
  const playSV = useSharedValue(playing), beatSV = useSharedValue(beat), colSV = useSharedValue(color), col2SV = useSharedValue(color2);
  const lv = useSharedValue<number[]>([0, 0, 0, 0, 0, 0, 0, 0]);
  const useKickRef = useKick();
  const motionSV = useSharedValue(motion);
  useEffect(() => { motionSV.value = motion; }, [motion]);
  useEffect(() => { playSV.value = playing; }, [playing]);
  useEffect(() => { beatSV.value = beat; }, [beat]);
  useEffect(() => { colSV.value = color; col2SV.value = color2; st.modify((s) => { 'worklet'; s.drawn = false; return s; }); }, [color, color2]);
  // Band levels from the native engine, ~30 times a second, only while Beat is on and music plays.
  useEffect(() => {
    if (!beat || !playing) { lv.value = [0, 0, 0, 0, 0, 0, 0, 0]; return; }
    const k = useKickRef; k.start();
    const i = setInterval(() => { if (AppState.currentState === 'active') lv.value = levels.slice(); }, 33);
    const off = loopOn('scene.levels30Hz');
    return () => { clearInterval(i); k.stop(); off(); };
  }, [beat, playing]);
  useEffect(() => loopOn('scene.frameCallback'), []);

  const lastT = useSharedValue(0);
  const prevPic = useSharedValue<SkPicture | null>(null);
  const own = useSharedValue(false); // pic holds a picture recorded here
  useFrameCallback((f) => {
    'worklet';
    // Boss draws at the display rate; 30 fps is plenty for these scenes and halves the GPU/CPU work on 120 Hz.
    if (f.timestamp - lastT.value < visualFrameMs.value - 1) return;
    const dtMs = Math.min(250, lastT.value ? f.timestamp - lastT.value : 16);
    lastT.value = f.timestamp;
    const play = playSV.value;
    st.modify((s) => {
      'worklet';
      if (weather && play !== s.wasPlaying) {
        if (play) { s.resumeAt = s.started ? s.elapsed : s.elapsed - 10; s.started = true; s.pauseAt = 1e9; } else s.pauseAt = s.elapsed;
        s.wasPlaying = play;
      }
      const winding = weather && !play && s.elapsed < s.pauseAt + wind;
      if (!play && !winding && s.drawn) return s;
      if (play || winding) s.elapsed += dtMs / 1000 * (beatSV.value ? motionSV.value : 1);
      const reactive = beatSV.value && play;
      const L = lv.value;
      const b = reactive ? (L[0] + L[1]) / 2 : 0, m = reactive ? (L[2] + L[3] + L[4]) / 3 : 0, hi = reactive ? (L[5] + L[6] + L[7]) / 3 : 0;
      s.kick = Math.max(b, s.kick * .82); s.bass += (b - s.bass) * .35; s.mid += (m - s.mid) * .35;
      const t0 = Date.now();
      const rec = Skia.PictureRecorder();
      const c = rec.beginRecording(Skia.XYWHRect(0, 0, width, height));
      const bin: { dispose?: () => void }[] = [];
      drawScene(bin, c, kind, s, width, height, natural ? RAIN_COLOR : colSV.value, natural ? RAIN_COLOR : col2SV.value, reactive, hi, play, dtMs / 1000);
      const old = pic.value;
      pic.value = rec.finishRecordingAsPicture();
      for (const o of bin) o.dispose?.();
      rec.dispose?.();
      // The previous frame's picture may still be on screen this frame: free the one before it.
      // The first one is the shared empty picture, never ours to free: disposed, it broke every canvas mounted
      // after it (no animation until some later render). Comparing with `empty` can't tell: here it is
      // another wrapper of the same native object.
      prevPic.value?.dispose?.();
      prevPic.value = own.value ? old : null;
      own.value = true;
      s.drawn = true;
      skiaStats.value = { frames: skiaStats.value.frames + 1, ms: skiaStats.value.ms + (Date.now() - t0) };
      return s;
    });
  }, true);

  return (
    <Canvas style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
      <Picture picture={pic} />
    </Canvas>
  );
}
