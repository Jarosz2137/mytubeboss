// Each song has smoke of its own, worked out from its title, so it is the same every time: where in the pattern it stands,
// how it is turned, how dense it is, and from which moment the figure's slow turn starts. With one pattern for all, two
// songs showed the same ribbons at the same second in another colour.
export type Smoke = { x: number; y: number; turn: number; zoom: number; start: number };
export function smokeOf(title: string): Smoke {
  let h = 2166136261;
  for (const c of title.normalize('NFC').toLowerCase().trim()) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  const next = () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { x: next() * 12 - 6, y: next() * 12 - 6, turn: next() * Math.PI * 2, zoom: .8 + next() * .45, start: 20 + next() * 400 };
}
