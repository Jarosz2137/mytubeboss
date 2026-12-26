// Tempo from the analysed curves (50 Hz), for songs where the native counter gave up: it listens to 32 s of bass only,
// so a broken beat, a quiet verse or no bass there left a song without a tempo. This one takes the whole song and all
// eight bands: every start of a sound counts, whatever plays it.
const HZ = 50;
type Song = { env: Uint8Array; bands: Uint8Array[] };
/** `fast`: eurobeat, hardbass, drum and bass by its title, so 88 there is 176. `slowed`: half time is the right reading there. `near`: a tempo tapped by hand, only made exact here. */
export function tempoOf(c: Song, how: { slowed?: boolean; fast?: boolean; near?: number } = {}): number | null {
  const n = Math.min(c.env.length, ...c.bands.map((b) => b.length));
  if (n < HZ * 15) return null;
  // Starts of sounds: rises only, each band against its own usual rise.
  const on = new Float32Array(n);
  for (const b of [c.env, c.env, ...c.bands]) {
    let mean = 0;
    for (let i = 2; i < n; i++) mean += Math.max(0, b[i] - b[i - 2]);
    mean /= n;
    if (mean < .5) continue;
    for (let i = 2; i < n; i++) { const d = b[i] - b[i - 2]; if (d > 0) on[i] += Math.min(6, d / mean); }
  }
  // Against the second around it, so a loud chorus does not outvote the rest.
  const x = new Float32Array(n);
  let sum = 0;
  const W = HZ;
  for (let i = 0; i < Math.min(n, W); i++) sum += on[i];
  for (let i = 0; i < n; i++) {
    if (i + W < n) sum += on[i + W];
    if (i - W - 1 >= 0) sum -= on[i - W - 1];
    const w = Math.min(n - 1, i + W) - Math.max(0, i - W) + 1, m = sum / w;
    x[i] = Math.max(-1, Math.min(4, (on[i] - m) / (m + .5)));
  }
  // How well the song matches itself moved by a lag. Every second lag sample is enough for the far ones.
  const MAX = Math.ceil(HZ * 60 / 70 * 8) + 2, ac = new Float32Array(MAX);
  let zero = 0;
  for (let i = 0; i < n; i += 2) zero += x[i] * x[i];
  if (!zero) return null;
  for (let l = 12; l < MAX && l < n / 2; l++) { let s = 0; for (let i = l; i < n; i += 2) s += x[i] * x[i - l]; ac[l] = s / zero; }
  const at = (l: number) => { const i = Math.floor(l), f = l - i; return i + 1 < MAX ? ac[i] * (1 - f) + ac[i + 1] * f : 0; };
  const score = (bpm: number) => {
    const p = HZ * 60 / bpm;
    // The beat, and that it still holds two, four and eight beats later: a chance match does not.
    const s = (at(p) + at(2 * p) + at(3 * p) * .5 + 1.5 * at(4 * p) + at(8 * p)) / 5;
    return { bpm, s: s * (1 - .12 * Math.abs(Math.log2(bpm / 125))) }; // of half and double, the more usual one
  };
  /** The best one between two tempos. */
  const between = (lo: number, hi: number) => { let b = score(lo); for (let v = lo; v <= hi; v *= 1.0025) { const x = score(v); if (x.s > b.s) b = x; } return b; };
  const all: { bpm: number; s: number }[] = [];
  for (let bpm = 75; bpm <= 175; bpm *= 1.0025) all.push(score(bpm));
  const top = all.reduce((a, b) => (b.s > a.s ? b : a)), mid = [...all].sort((a, b) => a.s - b.s)[all.length >> 1].s;
  if (how.near) {
    const by = between(how.near * .96, how.near * 1.04);
    return by.s > .035 && by.s - mid > .03 ? Math.round(by.bpm * 10) / 10 : how.near;
  }
  if (top.s < .035 || top.s - mid < .03) return null; // no pulse at all: rain, a cappella, ambient
  // Trap, rage, phonk, hardbass are written at 150-174, and their snare on every third beat reads as half of that.
  if (how.fast && !how.slowed) { // 130-200 there, and nothing else: neither half nor two thirds of it
    const quick = between(130, 200);
    if (quick.s > .02 && quick.s > top.s * .3) return Math.round(quick.bpm * 10) / 10;
  }
  if (top.bpm < 87.5 && !how.slowed) {
    const twice = between(top.bpm * 1.98, top.bpm * 2.02);
    if (twice.s > top.s * .55) return Math.round(twice.bpm * 10) / 10;
  }
  return Math.round(top.bpm * 10) / 10;
}
/** Tempos of a song that changes it on the way, in the order they come; null when it keeps one. Half and double are
 *  the same tempo here. A tempo counts when it holds for at least two neighbouring windows (some 30 s). */
export function tempoChanges(c: Song, how: { slowed?: boolean; fast?: boolean } = {}): number[] | null {
  const n = Math.min(c.env.length, ...c.bands.map((b) => b.length)), W = HZ * 20, H = HZ * 10;
  const got: (number | null)[] = [];
  for (let i = 0; i + W <= n; i += H) got.push(tempoOf({ env: c.env.subarray(i, i + W), bands: c.bands.map((b) => b.subarray(i, i + W)) }, how));
  const same = (a: number, b: number) => [.5, 1, 2, 2 / 3, 1.5, .75, 4 / 3].some((k) => Math.abs(a * k / b - 1) < .03);
  const out: number[] = [];
  for (let i = 1; i < got.length; i++) {
    const a = got[i - 1], b = got[i];
    if (a && b && Math.abs(a / b - 1) < .015 && !out.some((o) => same(o, b))) out.push(b);
  }
  return out.length > 1 ? out.map(Math.round) : null;
}
