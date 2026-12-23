// Profiler like Boss profiler.js: opt-in timing of named tasks (calls, total/max ms, bytes) and
// switches that turn single effects off for an A/B check of their cost. Plus the energy policy
// (Boss energy.js): heat or Low Power mode lower the effects; recovery waits 60 s.
import { useEffect, useState } from 'react';

import { record } from './log';

let enabled = false;
const stats = new Map<string, { n: number; total: number; max: number; bytes: number }>();
const jobs = new Map<object, { name: string; start: number }>();
export const profEnabled = () => enabled;
/** Live counts of things that run every frame, for the [energy] line. */
export const counters = { marquee: 0 };
/** React renders per component since the last [perf] line (does an animation re-render React?). */
export const renders: Record<string, number> = {};
export const countRender = (name: string) => { renders[name] = (renders[name] || 0) + 1; };
/** Active JS timers and frame callbacks by owner (are several loops doing the same work?). */
export const loops: Record<string, number> = {};
export const loopOn = (name: string) => { loops[name] = (loops[name] || 0) + 1; return () => { loops[name] = Math.max(0, (loops[name] || 1) - 1); }; };
export function profJob(name: string) {
  if (!enabled) return (_bytes = 0) => {};
  const token = {}, start = Date.now();
  jobs.set(token, { name, start });
  return (bytes = 0) => {
    jobs.delete(token);
    const ms = Date.now() - start, s = stats.get(name) || { n: 0, total: 0, max: 0, bytes: 0 };
    s.n++; s.total += ms; s.max = Math.max(s.max, ms); s.bytes += bytes; stats.set(name, s);
  };
}
export function profToggle() { if (enabled) profReport(); enabled = !enabled; stats.clear(); jobs.clear(); emit(); }
export function profReport() {
  record('[prof] tasks ' + JSON.stringify([...stats].map(([name, s]) => ({ name, calls: s.n, totalMs: s.total, maxMs: s.max, bytes: s.bytes }))), true);
  record('[prof] active ' + JSON.stringify([...jobs.values()].map((j) => ({ name: j.name, elapsedMs: Date.now() - j.start }))), true);
  record('[prof] off ' + JSON.stringify([...off]), true);
  stats.clear(); emit();
}
export const profStats = () => [...stats].map(([name, s]) => ({ name, ...s }));

// Effect switches (Boss: Rozmycie, Scena, Okładka BEAT, Ambient, Animacje CSS).
export const EFFECTS: [string, string][] = [['blur', 'Rozmycie tła'], ['scene', 'Scena'], ['art', 'Okładka BEAT'], ['wave', 'Fala'], ['ambient', 'Ambient (plamy)'], ['anim', 'Animacje']];
const off = new Set<string>();
// Low graphics quality drops the ambient blobs (set by src/store/quality.ts, read here without importing it).
let lowQuality = false;
export const setLowQuality = (v: boolean) => { if (v !== lowQuality) { lowQuality = v; emit(); } };
// Spanko (store/fx.ts): every effect and animation off, the whole app dimmed.
let quiet = false;
export const isQuiet = () => quiet;
export const setQuiet = (v: boolean) => { if (v !== quiet) { quiet = v; emit(); } };
export const isOff = (k: string) => quiet || off.has(k) || (k === 'scene' && level >= 3) || ((k === 'ambient' || k === 'wave') && level >= 2) || (k === 'ambient' && lowQuality);
export function toggleEffect(k: string) { if (off.has(k)) off.delete(k); else off.add(k); emit(); }
export function restoreEffects() { off.clear(); emit(); }

// Energy policy: 0 normal, 1 warm or Low Power, 2 serious heat (lighter effects), 3 critical (no scene).
let level = 0, recovery: ReturnType<typeof setTimeout> | null = null;
export const energyLevel = () => level;
export function applyEnergy(thermal: number, lowPower: boolean) {
  const next = Math.max(thermal, lowPower ? 1 : 0);
  const commit = () => { if (level !== next) { level = next; record(`[energy] policy ${level}`, true); emit(); } };
  if (next >= level) { if (recovery) clearTimeout(recovery); recovery = null; commit(); }
  else if (!recovery) recovery = setTimeout(() => { recovery = null; commit(); }, 60000);
}

const subs = new Set<() => void>();
function emit() { subs.forEach((f) => f()); }
export const onProf = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useProf() {
  const [, f] = useState(0);
  useEffect(() => { const g = () => f((x) => x + 1); subs.add(g); return () => { subs.delete(g); }; }, []);
  return { enabled, level, off, quiet };
}
