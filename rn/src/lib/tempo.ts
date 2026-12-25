// Tempo from the analysed curves (50 Hz), for songs where the native counter gave up: it listens to 32 s of bass only,
// so a broken beat, a quiet verse or no bass there left a song without a tempo. This one takes the whole song and all
// eight bands: every start of a sound counts, whatever plays it.
const HZ = 50;
export function tempoOf(c: { env: Uint8Array; bands: Uint8Array[] }): number | null {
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
  const all: { bpm: number; s: number }[] = [];
  for (let bpm = 75; bpm <= 175; bpm *= 1.0025) {
    const p = HZ * 60 / bpm;
    // The beat, and that it still holds two, four and eight beats later: a chance match does not.
    const s = (at(p) + at(2 * p) + at(3 * p) * .5 + 1.5 * at(4 * p) + at(8 * p)) / 5;
    all.push({ bpm, s: s * (1 - .12 * Math.abs(Math.log2(bpm / 125))) }); // of half and double, the more usual one
  }
  const top = all.reduce((a, b) => (b.s > a.s ? b : a)), mid = [...all].sort((a, b) => a.s - b.s)[all.length >> 1].s;
  if (top.s < .035 || top.s - mid < .03) return null; // no pulse at all: rain, a cappella, ambient
  return Math.round(top.bpm * 10) / 10;
}
