// Music DNA from the sound: tempo and energy measured by Beat, over what was really listened to.
import type { Listen } from './listens';

export type Heard = Listen & { bpm?: number; en?: number };
/** 75..150: a song counted at half or double time is the same tempo. */
export const fold = (b: number) => { while (b < 75) b *= 2; while (b >= 150) b /= 2; return b; };
/** Tempo as people say it. The analysis answers within 75..175, so nothing is halved here: 155 BPM hardbass was shown as 77. */
const real = (b: number) => { while (b < 75) b *= 2; return b; };
export const BINS = 10; // 75..175 by ten
export const PARTS: [string, string, (h: number) => boolean][] = [
  ['Rano', 'Rano', (h) => h >= 5 && h < 11], ['Dzień', 'W dzień', (h) => h >= 11 && h < 17],
  ['Wieczór', 'Wieczorem', (h) => h >= 17 && h < 22], ['Noc', 'W nocy', (h) => h >= 22 || h < 5]];

export type Sound = { known: number; songs: number; bpm: number; bins: number[]; parts: { name: string; bpm: number; en: number | null; n: number }[]; line: string; fastest: Heard | null; calmest: Heard | null; loudest: Heard | null };
export function soundDNA(rows: readonly Heard[], look: (id: string) => { bpm?: number | null; en?: number | null } | null): Sound | null {
  const songs = new Set<string>(), one = new Map<string, Heard>(), list: (Heard & { b: number })[] = [];
  for (const r of rows) {
    if (!r.qualified) continue;
    songs.add(r.id);
    // The count kept with the song first: it is newer than the one saved with the listening.
    const l = look(r.id), bpm = l?.bpm || r.bpm, en = r.en ?? l?.en ?? undefined;
    if (!bpm) continue;
    const x = { ...r, bpm, en, b: real(bpm) };
    list.push(x); one.set(r.id, x);
  }
  if (one.size < 5) return null;
  // By time listened, not by number of songs.
  const mean = (l: typeof list, v: (x: (typeof list)[0]) => number | undefined) => { let a = 0, w = 0; for (const x of l) { const y = v(x); if (y != null) { a += y * x.sec; w += x.sec; } } return w ? a / w : null; };
  const bins = new Array(BINS).fill(0);
  for (const x of list) bins[Math.min(BINS - 1, Math.max(0, Math.floor((x.b - 75) / 10)))] += x.sec;
  const at = PARTS.map(([name, , is]) => { const l = list.filter((x) => is(new Date(x.at).getHours())); return { name, bpm: Math.round(mean(l, (x) => x.b) || 0), en: mean(l, (x) => x.en), n: new Set(l.map((x) => x.id)).size }; });
  const sure = at.filter((p) => p.n >= 4), up = [...sure].sort((a, b) => b.bpm - a.bpm), when = (n: string) => PARTS.find((p) => p[0] === n)![1];
  const bpm = Math.round(mean(list, (x) => x.b)!);
  const line = sure.length < 2 ? 'Jak posłuchasz o różnych porach, zobaczysz tu, kiedy przyspieszasz.'
    : up[0].bpm - up[up.length - 1].bpm < 5 ? `Trzymasz równe tempo cały dzień, około ${bpm} BPM.`
    : `${when(up[0].name)} lecisz najszybciej, średnio ${up[0].bpm} BPM. ${when(up[up.length - 1].name)} schodzisz do ${up[up.length - 1].bpm}.`;
  const all = [...one.values()], byEn = all.filter((x) => x.en != null).sort((a, b) => b.en! - a.en!);
  return { known: one.size, songs: songs.size, bpm, bins, parts: at, line,
    fastest: [...all].sort((a, b) => real(b.bpm!) - real(a.bpm!))[0], loudest: byEn[0] || null, calmest: byEn[byEn.length - 1] || null };
}

/** This period against the one before it; null when the history does not reach back that far. */
export function against(rows: readonly Listen[], days: number, now = Date.now()) {
  const from = now - days * 864e5, before = from - days * 864e5;
  if (!days || !rows.length || rows[0].at > before + 864e5) return null;
  const min = (a: number, b: number) => rows.reduce((n, x) => n + (x.at >= a && x.at < b ? x.sec : 0), 0) / 60;
  const was = min(before, from), is = min(from, now + 1);
  return was < 10 ? null : Math.round((is / was - 1) * 100);
}
