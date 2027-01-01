// The background of a resident's song (chromeShader.ts), one shader on a small surface scaled up. It stands in for the
// blurred cover, the blobs, the grain and the scene, which are not drawn at all under it. Nothing runs on pause.
import { Canvas, FilterMode, MipmapMode, Skia, TileMode } from '@shopify/react-native-skia';
import { useEffect, useMemo } from 'react';
import { useSharedValue } from 'react-native-reanimated';

import { hornsNew, hornsStep, type Horns } from '../lib/horns';
import type { Resident } from '../lib/resident';
import { smokeOf, type Smoke } from '../lib/smoke';
import { record } from '../store/log';
import { useQuality } from '../store/quality';
import { CHROME_BALL, CHROME_MASK, chromeWith } from './chromeShader';
import { show, useDirectCanvas } from './directPicture';
import { levelsSV as lv, strikeSV, useKick } from './kick';
import { skiaStats, visualFrameMs } from './skiaStats';
import { figureSV } from './Afloat';
import { useVisualFrames } from './useVisualFrames';

let works: boolean | null = null;
/** Whether this phone's Skia takes the shaders; if not, the player keeps its usual background. */
export function chromeWorks() {
  if (works === null) {
    try { works = [CHROME_BALL, CHROME_MASK].every((s) => { const e = Skia.RuntimeEffect.Make(s); return !!e; }); } catch (e: any) { works = false; record(`[visual] chrome: ${e?.message || e}`, true); }
  }
  return works;
}

// A look comes from a file, so it is tried before it is used; one that does not compile leaves the flat mask.
const tried = new Map<string, boolean>();
function lookWorks(look: string) {
  if (!tried.has(look)) {
    let ok = false;
    try { ok = !!Skia.RuntimeEffect.Make(chromeWith(look)); } catch (e: any) { record(`[visual] look: ${String(e?.message || e).slice(0, 300)}`, true); }
    tried.set(look, ok);
  }
  return tried.get(look)!;
}

const tint3 = (hex: string) => { const n = parseInt(hex.replace('#', '').slice(0, 6), 16); return Number.isFinite(n) ? [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255] : [1, 1, 1]; };
type St = { t: number; kick: number; age: number[]; power: number[]; next: number; armed: boolean; idle: number; dim: number; rage: number; horns: Horns; drawn: boolean; smoke: Smoke };

export function ChromeScene({ title, who, playing, beat, drop, motion = 1, color, dim, width, height }: { title: string; who: Resident; playing: boolean; beat: boolean; drop: boolean; motion?: number; color: string; dim: number; width: number; height: number }) {
  // Points of the surface, not pixels of the screen: soft metal looks the same drawn smaller.
  const level = useQuality().effective, K = level === 'low' ? 3 : 2;
  const look = useMemo(() => (who.look && level !== 'low' && lookWorks(who.look) ? { key: `${who.name}:${who.look.length}`, code: chromeWith(who.look), horns: who.look.includes('hornsA') } : null), [who, level]);
  const w = Math.ceil(width / K), h = Math.ceil(height / K);
  const { ref, id: view } = useDirectCanvas('chrome');
  const mask = useMemo(() => (who.image && who.spikes && who.reach ? { key: `${who.name}:${who.image.length}`, data: who.image, numbers: [...who.spikes.flat(), ...who.reach.flat()] } : null), [who]);
  const smoke = useMemo(() => smokeOf(title), [title]), smokeSV = useSharedValue(smoke);
  const st = useSharedValue<St>({ t: smoke.start, smoke, kick: 0, age: [9, 9, 9, 9], power: [0, 0, 0, 0], next: 0, armed: true, idle: 0, dim, rage: 0, horns: hornsNew(), drawn: false });
  const playSV = useSharedValue(playing), beatSV = useSharedValue(beat), dimSV = useSharedValue(dim), motionSV = useSharedValue(motion), tint = useSharedValue(tint3(color));
  useEffect(() => { playSV.value = playing; beatSV.value = beat; motionSV.value = motion; dimSV.value = dim; }, [playing, beat, motion, dim]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { tint.value = tint3(color); st.modify((s) => { 'worklet'; s.drawn = false; return s; }); }, [color]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { smokeSV.value = smoke; st.modify((s) => { 'worklet'; s.drawn = false; return s; }); }, [smoke]); // eslint-disable-line react-hooks/exhaustive-deps
  const kicks = useKick();
  useEffect(() => { if (!beat || !playing) return; kicks.start(); return kicks.stop; }, [beat, playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const dropSV = useSharedValue(drop);
  useEffect(() => { dropSV.value = drop; }, [drop]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = useSharedValue(0);
  useVisualFrames('chrome', (now) => {
    'worklet';
    if (!view.value) return;
    const reactive = beatSV.value && playSV.value;
    // The metal is slow: 30 frames are enough until it has to hit with the bass.
    if (now - last.value < (reactive ? visualFrameMs.value : 33) - 1) return;
    const dt = Math.min(.25, last.value ? (now - last.value) / 1000 : .016);
    last.value = now;
    st.modify((s) => {
      'worklet';
      const play = playSV.value;
      // The next song's smoke is blown in, along with its cover, instead of jumping there.
      const S = s.smoke, N = smokeSV.value, blow = 1 - Math.exp(-dt * 3.5);
      const far = Math.abs(N.x - S.x) + Math.abs(N.y - S.y) + Math.abs(N.turn - S.turn);
      if (far > .0005) s.smoke = { x: S.x + (N.x - S.x) * blow, y: S.y + (N.y - S.y) * blow, turn: S.turn + (N.turn - S.turn) * blow, zoom: S.zoom + (N.zoom - S.zoom) * blow, start: N.start };
      if (!play && far < .01 && s.drawn && s.kick < .01 && Math.abs(s.dim - dimSV.value) < .01) return s;
      const H = s.horns;
      if (play) s.t += dt * motionSV.value;
      s.dim += (dimSV.value - s.dim) * Math.min(1, dt * 8);
      if (reactive) { hornsStep(H, lv.value, strikeSV.value, dt); s.kick += (H.hit - s.kick) * Math.min(1, dt * (H.hit > s.kick ? H.up : 9)); }
      else s.kick *= Math.exp(-dt * 7);
      const bass = reactive ? H.hit : 0;
      if (!reactive && play) { s.kick = Math.max(s.kick, .16 + .14 * Math.sin(s.t * .9)); s.idle += dt; }
      const burn = dropSV.value && play ? 1 : 0;
      s.rage += (burn - s.rage) * Math.min(1, dt * (burn ? 14 : 2.5));
      if (!reactive && play) s.kick = Math.max(s.kick, s.rage * (.6 + .3 * Math.sin(s.t * 9))); // no Beat: the crown still grows at the drop
      if (!reactive) for (let i = 0; i < 6; i++) { H.v[i] = 0; H.x[i] = s.kick; }
      const hit = (reactive && s.armed && bass > .5) || (!reactive && play && s.idle > 5);
      if (hit) { s.age[s.next] = 0; s.power[s.next] = reactive ? bass : .5; s.next = (s.next + 1) % 4; s.armed = false; s.idle = 0; }
      if (bass < .3) s.armed = true;
      for (let i = 0; i < 4; i++) s.age[i] = Math.min(9, s.age[i] + dt);
      const t0 = Date.now(), g = globalThis as any;
      // Made here, on the UI side, once for the app: what another side made and freed took the picture with it before.
      if (!g.__chrome) g.__chrome = { ball: null, mask: null, look: null, lookKey: '', key: '', img: null, child: null };
      const c = g.__chrome;
      if (look && c.lookKey !== look.key) { c.look?.dispose?.(); c.look = Skia.RuntimeEffect.Make(look.code); c.lookKey = look.key; }
      const solid = look && c.look;
      if (!solid && mask && c.key !== mask.key) {
        const data = Skia.Data.fromBase64(mask.data);
        c.child?.dispose?.(); c.img?.dispose?.();
        c.img = Skia.Image.MakeImageFromEncoded(data); data.dispose?.();
        c.child = c.img ? c.img.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None) : null;
        c.key = mask.key;
      }
      const own = !solid && mask && c.child;
      if (solid) { /* made above */ } else if (own) { if (!c.mask) c.mask = Skia.RuntimeEffect.Make(CHROME_MASK); } else if (!c.ball) c.ball = Skia.RuntimeEffect.Make(CHROME_BALL);
      figureSV.value = { t: s.t, kick: s.kick };
      const u = [w, h, s.t, s.kick, ...s.age, ...s.power, ...tint.value, s.dim, s.smoke.x, s.smoke.y, Math.cos(s.smoke.turn) * s.smoke.zoom, Math.sin(s.smoke.turn) * s.smoke.zoom];
      const shader = solid ? c.look.makeShader(look.horns ? [...u, s.rage, ...H.x] : [...u, s.rage]) : own ? c.mask.makeShaderWithChildren([...u, c.img.width() / 2, c.img.height(), s.rage, ...mask.numbers], [c.child]) : c.ball.makeShader(u);
      const rec = Skia.PictureRecorder(), canvas = rec.beginRecording(Skia.XYWHRect(0, 0, w, h)), p = Skia.Paint();
      p.setShader(shader);
      canvas.drawRect(Skia.XYWHRect(0, 0, w, h), p);
      show(view.value, rec.finishRecordingAsPicture());
      (shader as any).dispose?.(); (p as any).dispose?.(); (rec as any).dispose?.();
      s.drawn = true;
      skiaStats.value = { frames: skiaStats.value.frames + 1, ms: skiaStats.value.ms + (Date.now() - t0) };
      return s;
    });
  });
  return <Canvas ref={ref} style={{ pointerEvents: 'none', position: 'absolute', left: (width - w) / 2, top: (height - h) / 2, width: w, height: h, transform: [{ scale: K }] }} />;
}
