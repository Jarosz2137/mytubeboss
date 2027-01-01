// The hits of a song for what must move with them on any record. lib/thuds.ts looks for bass standing out of its own
// average; where a distorted bass is a wall, nothing stands out and the loudest part of the song had no hits at all.
// Here a hit is the moment the sound starts anew, in any band (the low ones count most), against the two seconds around
// it only: a few per cent of movement inside a wall is as good a hit there as a lone kick in a quiet verse.
const HZ = 50;
type Song = { env: Uint8Array; bands: Uint8Array[] };
export type Strikes = { at: Float32Array; power: Float32Array };
const LEAST = .2, ABOVE = 1.35;
const WEIGHT = [1.6, 1.6, 1.2, .9, .8, .7, .45, .35];

export function strikesOf(c: Song): Strikes {
  const n = Math.min(c.env.length, ...c.bands.map((b) => b.length)), R = HZ * 2;
  const on = new Float32Array(n), sum = new Float64Array(n + 1);
  const add = (b: Uint8Array, weight: number) => {
    sum[0] = 0;
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + (i > 1 ? Math.max(0, b[i] - b[i - 2]) : 0);
    for (let i = 2; i < n; i++) {
      const d = b[i] - b[i - 2];
      if (d <= 0) continue;
      const a = Math.max(0, i - R), e = Math.min(n, i + R), usual = (sum[e] - sum[a]) / (e - a);
      on[i] += weight * Math.min(7, d / (usual + 1.2)); // 1.2 of 255: the grain of a steady sound is not a rise
    }
  };
  add(c.env, 1.6);
  c.bands.forEach((b, k) => add(b, WEIGHT[k] ?? .5));
  const s = new Float32Array(n); // the two samples a start is spread over
  for (let i = 1; i < n - 1; i++) s[i] = on[i] * .5 + (on[i - 1] + on[i + 1]) * .25;
  const at: number[] = [], power: number[] = [];
  sum[0] = 0;
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + s[i];
  let last = -99;
  for (let i = 3; i < n - 3; i++) {
    const v = s[i];
    if (v <= s[i - 1] || v < s[i + 1] || v < s[i - 2] || v < s[i + 2]) continue;
    let top = 0;
    const a = Math.max(0, i - R * .75), e = Math.min(n, i + R * .75);
    for (let j = a | 0; j < e; j++) if (s[j] > top) top = s[j];
    const mean = (sum[e | 0] - sum[a | 0]) / (e - a), r = v / top;
    // Not only the biggest of the last seconds: in a loud part the lesser hits between them were thrown away, and the
    // figure answered one blow in four while a quiet verse had it move to everything. They come weaker, not never.
    if (r < LEAST || v < mean * ABOVE || v < 1.8) continue;
    const t = Math.max(0, (i - 1) / HZ), p = .3 + .7 * Math.sqrt(r);
    if (i - last < 5) { if (p > power[power.length - 1]) { at[at.length - 1] = t; power[power.length - 1] = p; last = i; } continue; }
    last = i; at.push(t); power.push(p);
  }
  return { at: Float32Array.from(at), power: Float32Array.from(power) };
}
/** The strike at time `t`: jumps to the power of the last hit and dies away, faster when the next one is close, so that
 *  it always falls before it. */
export function strikeAt(h: Strikes, t: number) {
  let a = 0, b = h.at.length;
  while (a < b) { const m = (a + b) >> 1; if (h.at[m] <= t) a = m + 1; else b = m; }
  const i = a - 1;
  if (i < 0) return 0;
  const gap = Math.max(.12, Math.min(.5, (h.at[i + 1] ?? 9e9) - h.at[i]));
  return h.power[i] * Math.exp(-(t - h.at[i]) * 2.2 / gap);
}
