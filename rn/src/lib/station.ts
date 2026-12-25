// The clock of a radio station: its programme is a list of songs that started at a moment, so what is on now
// follows from the time alone, whether anyone listens or not.
export type OnAir = { index: number; at: number };
export function onAir(lengths: readonly number[], started: number, now = Date.now()): OnAir | null {
  let t = (now - started) / 1000;
  if (!(t >= 0)) return null;
  for (let i = 0; i < lengths.length; i++) { if (t < lengths[i]) return { index: i, at: t }; t -= lengths[i]; }
  return null; // the programme is over
}
/** Known songs with a new one after every third. */
export function weave<T>(known: readonly T[], fresh: readonly T[], every = 3): T[] {
  const out: T[] = [], f = [...fresh];
  known.forEach((k, i) => { out.push(k); if ((i + 1) % every === 0 && f.length) out.push(f.shift()!); });
  return out;
}
/** No song follows the one it followed lately: `pairs` holds "a>b" of what went out. */
export function reshuffle<T extends { id: string }>(list: readonly T[], pairs: ReadonlySet<string>): T[] {
  const o = [...list], bad = (i: number) => i > 0 && i < o.length && pairs.has(`${o[i - 1].id}>${o[i].id}`);
  for (let i = 1; i < o.length; i++) {
    if (!bad(i)) continue;
    // The nearest song that can change places with it without making another old pair.
    for (let d = 1; d < o.length; d++) {
      const j = i + d < o.length ? i + d : i + d - o.length;
      if (j < 1 || j === i) continue;
      [o[i], o[j]] = [o[j], o[i]];
      if (![i, i + 1, j, j + 1].some(bad)) break;
      [o[i], o[j]] = [o[j], o[i]];
    }
  }
  return o;
}
/** Picks `n` songs, the likelier the more they weigh, none twice. */
export function draw<T>(items: readonly { x: T; w: number }[], n: number, rnd: () => number = Math.random): T[] {
  return items.map((i) => ({ x: i.x, k: Math.pow(rnd(), 1 / Math.max(.001, i.w)) })).sort((a, b) => b.k - a.k).slice(0, n).map((i) => i.x);
}
