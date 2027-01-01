// The letters of a resident's title: one thin line, drawn for this app. Each is a width and a path in a box 100 high
// (y down), to be stroked. Shapes, not a font: iOS drew "?" in a box for every letter of a font that came with an update.
const N = 'M0 100V30Q0 0 30 0H50Q80 0 80 30V100', C = 'M80 0H30Q0 0 0 30V70Q0 100 30 100H80', Z = 'M0 0H78L0 100H78';
const S = 'M78 0H28Q0 0 0 25Q0 50 28 50H52Q80 50 80 75Q80 100 52 100H0', O = 'M30 0H54Q84 0 84 30V70Q84 100 54 100H30Q0 100 0 70V30Q0 0 30 0Z';
const P = 'M0 100V0H54Q80 0 80 28Q80 56 54 56H0', E = 'M78 0H20Q0 0 0 20V80Q0 100 20 100H78M0 50H64', A = `${N}M0 62H80`, L = 'M0 0V80Q0 100 20 100H66';
const acute = (x: number) => `M${x - 6} -16L${x + 10} -32`, tail = (x: number) => `M${x} 100Q${x - 14} 112 ${x - 2} 122H${x + 6}`;
const SHAPES: Record<string, [number, string]> = {
  A: [80, A], B: [80, 'M0 0V100H54Q80 100 80 74Q80 48 54 48H0M54 48Q76 48 76 24Q76 0 54 0H0'], C: [80, C], D: [80, 'M0 0H45Q80 0 80 35V65Q80 100 45 100H0'], E: [78, E],
  F: [76, 'M0 100V20Q0 0 20 0H76M0 50H62'], G: [82, 'M80 0H30Q0 0 0 30V70Q0 100 30 100H82V52H46'], H: [80, 'M0 0V100M80 0V100M0 50H80'], I: [0, 'M0 0V100'],
  J: [60, 'M60 0V70Q60 100 30 100H0'], K: [74, 'M0 0V100M0 50H22L74 0M22 50L74 100'], L: [66, L], M: [104, 'M0 100V26Q0 0 26 0H78Q104 0 104 26V100M52 0V100'], N: [80, N],
  O: [84, O], P: [80, P], Q: [84, `${O}M54 72L86 106`], R: [80, `${P}M44 56L80 100`], S: [80, S], T: [80, 'M0 0H80M40 0V100'], U: [80, 'M0 0V70Q0 100 30 100H50Q80 100 80 70V0'],
  V: [84, 'M0 0L42 100L84 0'], W: [104, 'M0 0V74Q0 100 26 100H78Q104 100 104 74V0M52 100V24'], X: [80, 'M0 0L80 100M80 0L0 100'], Y: [80, 'M0 0L40 50L80 0M40 50V100'], Z: [78, Z],
  '0': [62, 'M31 0Q62 0 62 34V66Q62 100 31 100Q0 100 0 66V34Q0 0 31 0Z'], '1': [18, 'M0 0H18V100'], '2': [78, 'M0 0H50Q78 0 78 25Q78 50 50 50H28Q0 50 0 76V100H78'],
  '3': [78, 'M0 0H50Q78 0 78 25Q78 50 50 50H18M50 50Q78 50 78 75Q78 100 50 100H0'], '4': [80, 'M0 0V38Q0 58 20 58H80M64 0V100'], '5': [78, 'M74 0H0V46H48Q78 46 78 73Q78 100 48 100H0'],
  '6': [78, 'M74 0H28Q0 0 0 28V72Q0 100 28 100H50Q78 100 78 74Q78 48 50 48H0'], '7': [76, 'M0 0H76L30 100'], '8': [80, 'M28 48Q4 48 4 24Q4 0 28 0H52Q76 0 76 24Q76 48 52 48ZM28 48Q0 48 0 74Q0 100 28 100H52Q80 100 80 74Q80 48 52 48'],
  '9': [78, 'M4 100H50Q78 100 78 72V28Q78 0 50 0H28Q0 0 0 26Q0 52 28 52H78'],
  '!': [0, 'M0 0V70M0 90V100'], '?': [70, 'M0 0H44Q70 0 70 26Q70 50 44 50H34V70M34 90V100'], '.': [0, 'M0 92V100'], ',': [6, 'M6 90L0 112'], ':': [0, 'M0 28V36M0 84V92'], '-': [44, 'M0 50H44'], '–': [60, 'M0 50H60'], '+': [60, 'M0 50H60M30 20V80'],
  '/': [44, 'M0 100L44 0'], '(': [20, 'M20 -4Q0 20 0 50Q0 80 20 104'], ')': [20, 'M0 -4Q20 20 20 50Q20 80 0 104'], '[': [20, 'M20 0H0V100H20'], ']': [20, 'M0 0H20V100H0'], "'": [0, 'M0 0V24'], '’': [0, 'M0 0V24'], '"': [14, 'M0 0V24M14 0V24'],
  '&': [84, 'M84 100L22 30Q10 0 36 0Q62 0 50 28L14 56Q0 66 0 78Q0 100 28 100Q58 100 76 62'], '#': [76, 'M24 0L14 100M62 0L52 100M4 32H76M0 68H72'], $: [80, `${S}M40 -14V114`], '*': [44, 'M22 8V52M3 19L41 41M41 19L3 41'], '=': [60, 'M0 36H60M0 64H60'], _: [70, 'M0 100H70'], '%': [90, 'M14 0A14 16 0 1 0 14.1 0M76 68A14 16 0 1 0 76.1 68M76 0L14 100'],
  Ą: [80, A + tail(80)], Ć: [80, C + acute(44)], Ę: [78, E + tail(70)], Ł: [66, `${L}M-16 62L26 38`], Ń: [80, N + acute(40)], Ó: [84, O + acute(42)], Ś: [80, S + acute(42)], Ź: [78, Z + acute(40)], Ż: [78, `${Z}M39 -28V-18`],
  Ä: [80, `${A}M26 -24V-16M54 -24V-16`], Ö: [84, `${O}M28 -24V-16M56 -24V-16`], Ü: [80, 'M0 0V70Q0 100 30 100H50Q80 100 80 70V0M26 -24V-16M54 -24V-16'], É: [78, E + acute(40)],
};
const GAP = 30;

/** The way a resident writes. A title has few letters, so it may be all code: LEMON is L3M0N. Every E is a 3, every
 *  other O a 0 (one already in the title counts), the I's go ! and 1 in turn. A longer one gets one
 *  sign a word, or it reads as a dense cipher. Lists and search keep the real title. */
export function coded(title: string) {
  const t = title.normalize('NFC').toUpperCase();
  if (t.replace(/[^\p{L}\d]/gu, '').length > 16) {
    return t.split(' ').map((w) => (/\d/.test(w) || w.length < 4 ? w : w.replace(/[OEI]/, (c) => (c === 'O' ? '0' : c === 'E' ? '3' : '!')))).join(' ');
  }
  let o = 0, i = 0;
  return t.replace(/[EIO0]/g, (c) => (c === 'E' ? '3' : c === 'I' ? (i++ % 2 ? '1' : '!') : c === '0' ? (o = 1, '0') : o++ % 2 ? 'O' : '0'));
}
/** The title as pieces to stroke, each from its own left edge at `x`: letters, or whole words when there are many of them
 *  (each piece is a view that moves). Null when a letter is not here (Japanese, emoji). */
export function pieces(title: string) {
  const out: { d: string; x: number; w: number }[] = [], words = title.replace(/ /g, '').length > 24;
  let x = 0, fresh = true;
  for (const ch of title) {
    if (ch === ' ') { x += 46; fresh = true; continue; }
    const g = SHAPES[ch], p = out[out.length - 1];
    if (!g) return null;
    if (words && !fresh) { p.d += shift(g[1], x - p.x); p.w = x - p.x + g[0]; } else out.push({ d: g[1], x, w: g[0] });
    fresh = false;
    x += g[0] + GAP;
  }
  const end = out[out.length - 1];
  return end ? { list: out, width: end.x + end.w } : null;
}
// Moves a path sideways: every command here is absolute, so only its x's change.
const shift = (d: string, by: number) => d.replace(/([MLQHVAZ])([^MLQHVAZ]*)/g, (_, c: string, rest: string) => {
  const n = (rest.match(/-?[\d.]+/g) || []).map(Number);
  if (c === 'H') return c + (n[0] + by);
  if (c === 'V' || c === 'Z') return c + rest;
  if (c === 'A') return `A${n.slice(0, 5).join(' ')} ${n[5] + by} ${n[6]}`;
  return c + n.map((v, k) => (k % 2 ? v : v + by)).join(' ');
});
