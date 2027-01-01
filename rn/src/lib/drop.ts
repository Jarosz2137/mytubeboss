// Where the song drops, from the analysed curves (50 Hz). The native search begins at 12% of the song and moves in steps
// of 0.2 s, so a short song that drops early got the first moment it was allowed to look at (ZEPPELIN: 17.9 s for a drop
// in the 17th second). This one looks from the 5th second on and ends on the very hit the drop starts with.
import { thudsOf } from './thuds';

const HZ = 50, W = HZ * 4;
type Song = { env: Uint8Array; bands: Uint8Array[] };
export function dropOf(c: Song): number | null {
  const n = Math.min(c.env.length, ...c.bands.map((b) => b.length));
  if (n < HZ * 15) return null;
  const all = new Float64Array(n + 1), low = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    let e = 0;
    for (const b of c.bands) e += b[i];
    all[i + 1] = all[i] + e / c.bands.length / 255;
    low[i + 1] = low[i] + (c.bands[0][i] + c.bands[1][i]) / 510;
  }
  const mean = (p: Float64Array, a: number, b: number) => { const x = Math.max(0, a), y = Math.min(n, b); return y > x ? (p[y] - p[x]) / (y - x) : 0; };
  // The same measure as the native one: four seconds after against four before, and how full it is after.
  const jump = (i: number) => mean(all, i, i + W) * 1.25 - mean(all, i - W, i);
  const usual = Math.floor(n * .12);
  let best = -1, at = -1;
  for (let i = HZ * 5; i < n * .85; i += 2) {
    const s = jump(i) * (i < usual ? .93 : 1); // the beat coming in after a short intro is not yet the drop, unless nothing later beats it
    if (s > best) { best = s; at = i; }
  }
  if (at < 0) return null;
  // The hit it starts with: full right after it, hollow right before it, and near the jump.
  const hit = (i: number) => (mean(low, i, i + 20) - mean(low, i - 20, i)) + .7 * (mean(all, i, i + 20) - mean(all, i - 20, i)) + 1.2 * (jump(i) - best);
  const t = thudsOf(c.env, c.bands[0]);
  let top = hit(at), exact = at / HZ;
  for (let k = 0; k < t.at.length; k++) {
    const i = Math.round(t.at[k] * HZ);
    if (Math.abs(i - at) > HZ * 1.5) continue;
    const s = hit(i) + .05;
    if (s > top) { top = s; exact = t.at[k]; }
  }
  return Math.round(exact * 100) / 100;
}
