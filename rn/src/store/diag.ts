// Power diagnostics recorded by the app itself: CPU share of the app process, battery drain per hour
// (only while not charging), thermal state and memory, sampled every 30 s for the whole session
// (also in the background while music plays) and kept per session on the phone.
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import * as player from '../player/player';
import { jsonFile } from './jsonFile';
import { record } from './log';
import { applyEnergy, counters } from './prof';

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
    session.samples.push({ at: Date.now(), cpu: d.cpu, battery: d.battery, charging: d.charging, thermal: d.thermal, mem: d.mem, playing: player.getState().playing, fg: d.foreground });
    const all = store.get().filter((s) => s.id !== session.id);
    store.set([...all, { ...session, samples: [...session.samples] }].slice(-20));
  }
  subs.forEach((f) => f());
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
