// Bass in the hand: when to thud, found ahead from the analysed bass (50 Hz) instead of being caught live.
// Live meant looking 30 times a second and waiting for the bass to fall silent before the next thud; in hardbass
// (150+ BPM, a bass note between the kicks) it never does, so thuds were skipped and the rest came up to 33 ms late.
export type Thuds = { at: Float32Array; power: Float32Array; soft: Uint8Array };
const HZ = 50;

/** `env`: bass above its own average, 0..255. `low`: the level of the lowest band, tells a kick from a bass note. */
export function thudsOf(env: Uint8Array, low?: Uint8Array): Thuds {
  const at: number[] = [], power: number[] = [], raw: number[] = [];
  const n = env.length;
  let floor = 0, lastI = -99;
  for (let i = 1; i < n - 1; i++) {
    // A hit is a rise out of the dip before it, however shallow the dip is.
    let dip = 255;
    for (let j = Math.max(0, i - 5); j <= i; j++) dip = Math.min(dip, env[j]);
    floor += (env[i] - floor) * .02;
    const v = env[i];
    if (v < 46 || v < env[i - 1] || v <= env[i + 1] && env[i + 1] !== v || v - dip < Math.max(26, v * .22)) continue;
    // The steepest step before the top is where the drum is struck; between two samples by their share.
    let s = i, best = 0;
    for (let j = Math.max(1, i - 4); j <= i; j++) if (env[j] - env[j - 1] > best) { best = env[j] - env[j - 1]; s = j; }
    if (s - lastI < 6) { // the same hit, still growing
      if (raw.length && v > raw[raw.length - 1]) raw[raw.length - 1] = v;
      continue;
    }
    lastI = s;
    at.push(Math.max(0, (s - .5) / HZ)); raw.push(Math.max(v, low ? low[s] * .6 : 0));
  }
  // Against the hits around it: a bass note between two kicks is felt, but softer.
  const soft = new Uint8Array(at.length);
  for (let k = 0; k < at.length; k++) {
    let top = 0;
    for (let j = Math.max(0, k - 4); j < Math.min(at.length, k + 5); j++) top = Math.max(top, raw[j]);
    const r = raw[k] / (top || 1);
    soft[k] = r < .72 ? 1 : 0;
    power.push(Math.min(1, (.5 + .5 * raw[k] / 255) * (soft[k] ? .62 : 1)));
  }
  return { at: Float32Array.from(at), power: Float32Array.from(power), soft };
}
/** Index of the first thud at or after `t`. */
export function firstFrom(at: Float32Array, t: number) {
  let a = 0, b = at.length;
  while (a < b) { const m = (a + b) >> 1; if (at[m] < t) a = m + 1; else b = m; }
  return a;
}
/** The strike at time `t`: jumps to the power of the last hit and dies away. However distorted the bass, this one moves. */
export function strikeAt(h: Thuds, t: number) {
  let top = 0;
  for (let i = firstFrom(h.at, t + .0001) - 1, k = 0; i >= 0 && k < 3; i--, k++) top = Math.max(top, h.power[i] * Math.exp(-(t - h.at[i]) * 8.5));
  return top;
}
