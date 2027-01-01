// How long each spike of a resident's figure is. Loudness alone stood still at the top on a distorted record, where the
// bass is at its loudest all the time and moves by a few per cent. Here every band is stretched between its own low and
// high of the last second or so, so what counts is the hit, however thick the wall of sound it sits in. All spikes go
// with the bass; each also has a part of the sound of its own, so they do not move as one.
export type Horns = { lo: number[]; hi: number[]; x: number[]; v: number[]; peak: number; hit: number; up: number };
export const hornsNew = (): Horns => { 'worklet'; return { lo: [0, 0, 0, 0, 0, 0, 0, 0, 0], hi: [0, 0, 0, 0, 0, 0, 0, 0, 0], x: [0, 0, 0, 0, 0, 0], v: [0, 0, 0, 0, 0, 0], peak: .2, hit: 0, up: 38 }; };

/** `L`: 8 bands now, 0..1; `env`: the strike of the last bass hit dying away, 0..1. Changes `s`; `s.x` are the six lengths (0..~1.15). */
export function hornsStep(s: Horns, L: number[], env: number, dt: number) {
  'worklet';
  const c = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  // In a loud part the yardstick is forgotten quicker: after a big blow the next lesser ones were measured against it.
  const rush = Math.max(0, Math.min(1, (s.peak - .25) / .25));
  for (let b = 0; b < 9; b++) {
    const v = b < 8 ? L[b] : env;
    s.lo[b] += (v - s.lo[b]) * Math.min(1, dt / (v < s.lo[b] ? .05 : 1.1 - .6 * rush));
    s.hi[b] += (v - s.hi[b]) * Math.min(1, dt / (v > s.hi[b] ? .02 : 1.3 - .9 * rush));
    // Under this range it is only the grain of the sound, not a hit: not blown up to full length.
    const range = Math.max(s.hi[b] - s.lo[b], b < 8 ? .09 - .04 * rush : .22);
    c[b] = Math.max(0, Math.min(1, (v - s.lo[b]) / range));
  }
  // How big the movement may be. The bands are scaled to the loudest moments of the whole song, so this tells a calm
  // part from a full one. Measured against the last seconds instead, a calm part became the loudest thing around after
  // ten seconds and was danced to like the drop. `peak`: that level, up at once and down over a second.
  let all = 0;
  for (let b = 2; b < 8; b++) all += L[b] / 6;
  // Bass, and little else: a guitar alone fills every band from 110 Hz up as far as it ever goes in that song, and the
  // figure shook to each pluck of an intro without a single bass note. Only the lowest band is never filled by it.
  const loud = L[0] * (.72 + .18 * L[1] + .1 * all);
  s.peak += (loud - s.peak) * Math.min(1, dt / (loud > s.peak ? .1 : 1.3));
  // Two things on top of each other: a body that stands as long as there is bass (only hits looked as if there was hardly
  // any), and the hit, which takes the rest of the way up to the full length.
  const f = Math.max(0, Math.min(1, (s.peak - .08) / .46)), full = f * f * (3 - 2 * f);
  const body = .24 * full, size = .09 + .91 * full;
  const bass = Math.pow(Math.min(1, c[8] * .95 + (c[0] + c[1]) / 2 * .4), .8);
  s.hit = bass * size;
  s.up = 9 + 29 * full; // how fast it may jump: in a calm part it swells instead
  //            top   up    front  middle  side  low
  const own = [c[0], c[3], c[4], c[5], c[1], c[2]], part = [.1, .35, .4, .45, .3, .35];
  for (let i = 0; i < 6; i++) {
    const quick = 15 + 37 * full, to = body + (1 - body) * size * Math.min(1, 1.15 * (bass * (1 - part[i]) + own[i] * part[i]));
    // A spring: shoots out, swings a little past and comes back softer.
    let left = dt;
    while (left > 0) {
      const d = Math.min(.006, left), w = to > s.x[i] ? quick : 9 + 4 * full + 7 * rush; // and falls in time for the next one
      left -= d;
      s.v[i] += ((to - s.x[i]) * w * w - s.v[i] * 2 * (to > s.x[i] ? .62 : .75) * w) * d;
      s.x[i] = Math.max(0, Math.min(1.15, s.x[i] + s.v[i] * d));
    }
  }
}
