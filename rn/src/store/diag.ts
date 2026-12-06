// Power diagnostics recorded by the app itself: CPU share of the app process, battery drain per hour
// (only while not charging), thermal state and memory, sampled every 30 s for the whole session
// (also in the background while music plays) and kept per session on the phone.
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import * as player from '../player/player';
import { jsonFile } from './jsonFile';
import { record } from './log';
import { applyEnergy, counters, loops, renders } from './prof';
import { skiaStats } from '../ui/skiaStats';
import { adaptFrameRate } from './frameRate';

export type Sample = { at: number; cpu: number; battery: number; charging: boolean; thermal: number; mem: number; playing: boolean; fg: boolean };
export type Session = { id: string; start: number; samples: Sample[] };
const store = jsonFile<Session[]>('diag.json', []);
const session: Session = { id: Date.now().toString(36), start: Date.now(), samples: [] };
const subs = new Set<() => void>();
let last: { cpu: number; wall: number } | null = null;
export let live = { cpuPct: 0, mem: 0, js: 0, gfx: 0, media: 0, battery: -1, charging: false, thermal: 0, lowPower: false };

async function sample(save: boolean) {
  let d;
  try { d = await DripAudio.diag(); } catch { return; }   // older binary: no diagnostics
  // Wall time from the JS clock: the native uptime clock stops while the phone sleeps, so a sample
  // taken on wake divided a normal CPU delta by a too-short time and showed 140-260%.
  const wall = Date.now() / 1000;
  if (last) {
    const dw = wall - last.wall;
    if (dw > 0) live = { ...live, cpuPct: Math.max(0, ((d.cpu - last.cpu) / dw) * 100) };
  }
  last = { cpu: d.cpu, wall };
  // Hermes heap (JS objects), to tell JS memory apart from native (images, Skia, audio, engine).
  const hs = (globalThis as any).HermesInternal?.getInstrumentedStats?.();
  const js = hs ? (hs.js_heapSize || hs.js_allocatedBytes || 0) / 1048576 : 0;
  live = { ...live, js, gfx: (d as any).gfx || 0, media: (d as any).media || 0, mem: d.mem, battery: d.battery, charging: d.charging, thermal: d.thermal, lowPower: d.lowPower };
  applyEnergy(d.thermal, d.lowPower);
  if (save) {
    record(`[energy] ${JSON.stringify({ cpu: Math.round(live.cpuPct * 10) / 10, battery: d.battery, charging: d.charging, thermal: d.thermal, lowPower: d.lowPower, mem: Math.round(d.mem), js: Math.round(js), gfx: Math.round((d as any).gfx || 0), media: Math.round((d as any).media || 0), play: player.getState().playing, mq: counters.marquee })}`);
    perfLine(d as any);
    session.samples.push({ at: Date.now(), cpu: d.cpu, battery: d.battery, charging: d.charging, thermal: d.thermal, mem: d.mem, playing: player.getState().playing, fg: d.foreground });
    const all = store.get().filter((s) => s.id !== session.id);
    store.set([...all, { ...session, samples: [...session.samples] }].slice(-20));
  }
  subs.forEach((f) => f());
}
// [perf]: where the CPU goes per thread, how many frames the window drew and how long they took,
// which components re-rendered and which loops/frame callbacks are alive. Android fills threads/frames.
let lastPerf: { at: number; threads: Record<string, number>; frames: any; skia: { frames: number; ms: number } } | null = null;
function perfLine(d: { threads?: Record<string, number>; frames?: any; thermal?: number; lowPower?: boolean }) {
  const at = Date.now() / 1000;
  const sk = { ...skiaStats.value };
  // A sample right after coming back from the background (timers fire together) has a near-zero window:
  // no line from it (it printed Infinity% and 600% CPU), just a fresh baseline.
  if (lastPerf && at - lastPerf.at < 5) { lastPerf = { at, threads: d.threads || {}, frames: d.frames, skia: sk }; return; }
  if (lastPerf && d.threads) {
    const dt = at - lastPerf.at;
    const th = Object.entries(d.threads).map(([k, v]) => [k, ((v - (lastPerf!.threads[k] || 0)) / dt) * 100] as [string, number])
      .filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `${k} ${v.toFixed(0)}%`).join(', ');
    const f = d.frames, pf = lastPerf.frames;
    const n = f && pf ? f.n - pf.n : 0;
    const fr = f && pf ? `${(n / dt).toFixed(0)} fps @${Math.round(f.hz)} Hz, ${n ? ((f.totalMs - pf.totalMs) / n).toFixed(1) : 0} ms/frame, gpu ${n ? ((f.gpuMs - pf.gpuMs) / n).toFixed(1) : 0} ms, slow ${f.slow - pf.slow}` : '';
    // Per-frame ms by stage (Android): UI thread = anim/layout/draw, RenderThread = sync/cmd/swap.
    const stg = f?.stages && pf?.stages && n ? Object.keys(f.stages).map((k) => [k, (f.stages[k] - (pf.stages[k] || 0)) / n] as [string, number]).filter(([, v]) => v >= .1).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' ') : '';
    const skn = sk.frames - lastPerf.skia.frames;
    const skia = skn ? `skia ${(skn / dt).toFixed(0)}/s ${((sk.ms - lastPerf.skia.ms) / skn).toFixed(1)} ms` : 'skia 0';
    const rr = Object.entries(renders).filter(([, v]) => v).map(([k, v]) => `${k} ${(v / dt).toFixed(1)}/s`).join(', ');
    const lp = Object.entries(loops).filter(([, v]) => v).map(([k, v]) => `${k}×${v}`).join(', ');
    record(`[perf] threads: ${th}`);
    record(`[perf] ${fr}${stg ? ` (${stg})` : ''}; ${skia}; renders: ${rr || '-'}; loops: ${lp || '-'}`);
    
  }
  if (lastPerf) {
    const f = d.frames, pf = lastPerf.frames, n = f && pf ? f.n - pf.n : 0;
    // Cost of a frame = the work in it (UI thread + RenderThread stages), not its total duration: the total
    // also counts the wait for the next vsync and buffer, so at 60 Hz even a light frame read ~17 ms and
    // the budget wrongly kept the player on the 30 fps profile.
    const work = f?.stages && pf?.stages && n ? Object.keys(f.stages).filter((k) => k !== 'delay').reduce((a, k) => a + (f.stages[k] - (pf.stages[k] || 0)), 0) / n : 0;
    adaptFrameRate({ thermal: d.thermal || 0, lowPower: !!d.lowPower, frames: n, slow: n ? f.slow - pf.slow : 0, meanMs: work || (n ? (f.totalMs - pf.totalMs) / n : 0), hz: f?.hz || 0 });
  }
  for (const k of Object.keys(renders)) renders[k] = 0;
  lastPerf = { at, threads: d.threads || {}, frames: d.frames, skia: sk };
}

void sample(true);
setInterval(() => void sample(true), 30000);

/** Live view: sample every 2 s while the screen is open. */
export function useDiag() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    subs.add(f);
    const i = setInterval(() => void sample(false), 2000);
    return () => { subs.delete(f); clearInterval(i); };
  }, []);
  return { live, session, sessions: store.get() };
}

/** Summary of a session: average CPU, battery drop per hour over non-charging stretches. */
export function summarize(s: Session) {
  const pts = s.samples;
  if (pts.length < 2) return null;
  const a = pts[0], b = pts[pts.length - 1];
  const hours = (b.at - a.at) / 3600000;
  const cpuAvg = hours > 0 ? ((b.cpu - a.cpu) / ((b.at - a.at) / 1000)) * 100 : 0;
  let drop = 0, t = 0;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i];
    if (p.charging || q.charging || p.battery < 0 || q.battery < 0) continue;
    drop += Math.max(0, p.battery - q.battery); t += q.at - p.at;
  }
  const bg = pts.filter((x) => !x.fg).length / pts.length, playing = pts.filter((x) => x.playing).length / pts.length;
  return { hours, cpuAvg, drainPerHour: t > 10 * 60000 ? (drop * 100) / (t / 3600000) : null, measuredMin: t / 60000, bgShare: bg, playShare: playing, maxThermal: Math.max(...pts.map((x) => x.thermal)), mem: b.mem };
}

// A sample shortly after every foreground/background switch, so the log shows memory at each trip.
AppState.addEventListener('change', () => { setTimeout(() => { void sample(true).catch(() => {}); }, 3000); });
