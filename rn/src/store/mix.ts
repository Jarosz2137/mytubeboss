// Transitions: one track fades into the next with no silence between them. The player asks here when and how;
// the BEAT analysis tells where the music really starts and ends (without it: the file's own ends) and whether their beats fit.
import * as player from '../player/player';
import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { analyse, beatInfo, curves, type Curves } from './beat';
import { getFx, openDoor, speedOf } from './fx';
import { loadLyrics, lyricsOf, singingEnds } from './lyrics';
import { getModes, type Modes } from './modes';

/** Seconds where the sound starts and ends: first/last moment louder than a whisper against the track's usual level. */
export function soundEdges(c: Curves | null, duration: number) {
  const n = c ? Math.min(...c.bands.map((b) => b.length)) : 0;
  if (!c || n < 500) return { start: 0, end: duration, last: duration };
  const e = (i: number) => { let v = 0; for (const b of c.bands) v += b[i]; return v; };
  let sum = 0, k = 0;
  for (let i = 0; i < n; i += 10) { sum += e(i); k++; }
  const gate = sum / k * .04;
  // Five frames in a row (0.1 s), so a click in the silence isn't the music.
  const loud = (i: number, d: number) => { for (let j = 0; j < 5; j++) if (!(e(i + j * d) > gate)) return false; return true; };
  let a = 0, b = n - 1;
  while (a < n - 5 && !loud(a, 1)) a++;
  while (b > 5 && !loud(b, -1)) b--;
  // A song that fades out by itself is already gone for the ear a while before its last sound: `body` is where it
  // is still properly there (2 s average), never more than 5 s before (more looked like the song was cut off).
  let body = b;
  for (let i = b; i > Math.max(150, b - 5 * 50); i -= 10) {
    let v = 0;
    for (let j = 0; j < 100; j += 5) v += e(Math.max(0, i - j));
    if (v / 20 > sum / k * .3) { body = i; break; }
  }
  // Never cuts more than this off: a long quiet intro is part of the song.
  return { start: Math.max(0, Math.min(a / 50 - .05, 6)), end: Math.min(duration, Math.max(body / 50 + .1, duration - 10)), last: Math.min(duration, b / 50 + .1) };
}

/** Beat grid around a place: exact period (s) and the time of one beat, or null when the pulse isn't clear there.
 *  The analysis gives the tempo for the whole track; here it is refined and the beat's moment found by folding the
 *  bass hits (50 Hz) over one period. */
export function gridAt(c: Curves | null, bpm: number | null | undefined, from: number, seconds = 14) {
  const lo = Math.max(0, Math.floor(from * 50)), hi = c ? Math.min(c.env.length, Math.floor((from + seconds) * 50)) : 0;
  if (!c || !bpm || hi - lo < 300) return null;
  const B = 24;
  let best = { score: 0, period: 0, phase: 0 };
  for (let d = -.012; d <= .012; d += .001) {
    const period = 60 / bpm * (1 + d), bins = new Float64Array(B);
    let all = 0;
    for (let i = lo; i < hi; i++) {
      const f = (i / 50 / period) % 1 * B, a = Math.floor(f), r = f - a, v = c.env[i];
      bins[a % B] += v * (1 - r); bins[(a + 1) % B] += v * r; all += v;
    }
    if (!all) return null;
    for (let b = 0; b < B; b++) {
      const l = bins[(b + B - 1) % B], m = bins[b], r = bins[(b + 1) % B], score = (l + m + r) / all;
      if (score > best.score) best = { score, period, phase: (b + (r - l) / (l + m + r || 1)) / B };
    }
  }
  if (best.score < .3) return null; // 3 of 24 bins hold 12.5% when there is no beat at all
  return { period: best.period, beat: (Math.ceil(lo / 50 / best.period - best.phase) + best.phase) * best.period };
}
const near = (g: { period: number; beat: number }, t: number) => g.beat + Math.round((t - g.beat) / g.period) * g.period;

const asked = new Set<string>();
const tried = new Set<string>();
const learn = (id: string) => {
  if (tried.has(id) || curves(id)) return;
  tried.add(id);
  if (tried.size > 200) tried.clear();
  void analyse(id);
};

// The player asks twice a second for the whole song, also in the background. The plan changes only when what it is
// made of does: finding both beat grids anew each time took several % of a core.
let made: { from: unknown[]; plan: ReturnType<typeof planMix> } | null = null;
player.setMixer((cur, next, duration, position) => {
  if (!getFx().cross || duration < 45) return null;
  if (position > 12) { learn(cur.id); learn(next.id); if (lyricsOf(cur.id) === undefined && !asked.has(cur.id)) { asked.add(cur.id); void loadLyrics(cur).catch(() => {}); } }
  const speed = speedOf(getFx().slow) * player.getState().rate;
  const a = curves(cur.id), b = curves(next.id);
  const bpmA = beatInfo(cur.id)?.bpm, bpmB = beatInfo(next.id)?.bpm, words = lyricsOf(cur.id), set = getModes().mix;
  const from = [cur.id, next.id, duration, speed, a, b, bpmA, bpmB, words, set];
  if (made && from.every((x, i) => x === made!.from[i])) return { ...made.plan, speed };
  const tail = soundEdges(a, duration), { start } = soundEdges(b, next.durationSec || 0);
  // Words sung over a quiet ending count as the song: where the timed lyrics are known, not before they are over.
  const end = Math.min(tail.last, Math.max(tail.end, singingEnds(words)));
  made = { from, plan: planMix(a, bpmA, end, b, bpmB, start, speed, set) };
  return { ...made.plan, speed };
});

/** How two tracks meet. The engine fades with cos/sin, so in the middle of a fade both are at 71%: the middle is put
 *  at the END of the old song. It plays its last word at practically full level while the new one comes in under it;
 *  fading it out before its end swallowed words sung to the last second. Starts on a beat; tempos within 10% (half and
 *  double time count) run together, the new one at the old one's tempo, then easing back; others overlap shorter.
 *  Cuts only when "Tnij" is chosen: tried for clashing tempos on 23.12, most pairs clash and it sounded chopped. */
export function planMix(a: Curves | null, bpmA: number | null | undefined, end: number, b: Curves | null, bpmB: number | null | undefined, start: number, speed: number, set: Modes['mix'] = { how: 'auto', beats: 16 }) {
  const ga = gridAt(a, bpmA, end - 20), gb = gridAt(b, bpmB, start);
  let first = gb ? near(gb, start) : start;
  if (gb && first < start - .03) first += gb.period;
  first = Math.max(0, first);
  if (set.how === 'cut') return { at: end - .2 * speed, seconds: .4, startAt: first, tempo: 1, glide: 0, swapBass: 0, how: 'cut' };
  // together: seconds both can be heard before the old one is over. The screen changes over at that end, so this is
  // also what the new song's clock starts with: 8-10 s looked like its beginning was skipped.
  if (!ga || !gb) {
    const together = { 8: 2.5, 16: 4, 32: 7 }[set.beats];
    return { at: end - together * speed, seconds: together * 2, startAt: first, tempo: 1, glide: 0, swapBass: 1, how: 'fade' };
  }
  const ratio = [1, 2, .5].map((k) => gb.period * k / ga.period).sort((x, y) => Math.abs(x - 1) - Math.abs(y - 1))[0];
  const fits = Math.abs(ratio - 1) < .1;
  const most = { 8: 3, 16: 5, 32: 9 }[set.beats] * (fits ? 1 : .7);
  let beats: number = set.beats;
  while (beats > 4 && beats * ga.period / speed > most) beats /= 2;
  let last = near(ga, end);
  if (last > end + .05) last -= ga.period;
  return { at: last - beats * ga.period, seconds: beats * ga.period / speed * 2, startAt: first, tempo: fits ? ratio : 1, glide: fits ? 8 : 0, swapBass: 1, how: fits ? 'beat' : 'layer' };
}

// "Through the wall": the door opens exactly on the drop. The position comes every half a second (every 5 s in
// the background), so the last stretch is a timer, checked against the engine when it fires.
let door: ReturnType<typeof setTimeout> | null = null;
function watchDoor(position: number) {
  const f = getFx(), s = player.getState(), id = player.current()?.id;
  if (!f.wall || f.inside || !id || !s.playing || s.loading) return;
  learn(id);
  const drop = beatInfo(id)?.drop;
  if (!drop || door) return;
  const speed = speedOf(f.slow) * s.rate, left = (drop - position) / speed;
  if (left < 0 || left > 6) return;
  door = setTimeout(() => {
    door = null;
    if (player.current()?.id !== id || !player.getState().playing) return;
    try { if (Math.abs(DripAudio.getPosition().position - drop) < .5) openDoor(); } catch { /* */ }
  }, Math.max(0, left * 1000 - 20));
}
player.subscribe((s) => watchDoor(s.position));
player.onBackgroundTick(watchDoor);
