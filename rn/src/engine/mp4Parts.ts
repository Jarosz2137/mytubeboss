// Splits a fragmented MP4 (what YouTube sends) as it arrives, in pieces cut anywhere, into whole fragments, so the
// file on disk can be played before the rest is there. Knows up to which second it has been written.
type Box = { type: string; size: number; head: number };
const u32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const u64 = (b: Uint8Array, i: number) => u32(b, i) * 4294967296 + u32(b, i + 4);
const name = (b: Uint8Array, i: number) => String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
function box(b: Uint8Array, i: number): Box | null {
  if (b.length - i < 8) return null;
  const s = u32(b, i);
  if (s !== 1) return { type: name(b, i), size: s, head: 8 };
  return b.length - i < 16 ? null : { type: name(b, i), size: u64(b, i + 8), head: 16 };
}
/** Offset of the first box along `path`, inside the box that starts at `at`. */
function find(b: Uint8Array, at: number, path: string[]): number {
  const outer = box(b, at);
  if (!outer) return -1;
  for (let i = at + outer.head, end = at + outer.size; i < end;) {
    const c = box(b, i);
    if (!c || c.size < 8) return -1;
    if (c.type === path[0]) return path.length === 1 ? i : find(b, i, path.slice(1));
    i += c.size;
  }
  return -1;
}

export function mp4Parts(write: (u8: Uint8Array) => void) {
  let rest = new Uint8Array(0);       // the start of a box whose header or body isn't complete yet
  let pass = 0;                       // bytes of the current media box still to come
  let held: Uint8Array[] = [];        // the fragment being received: written once it is whole
  let scale = 0, until = 0, sidxAt = -1, mehdAt = -1, written = 0, inFragment = false;
  const out = (u8: Uint8Array) => { if (inFragment) held.push(u8); else { write(u8); written += u8.length; } };
  const flush = () => { for (const u of held) { write(u); written += u.length; } held = []; };
  return {
    /** Seconds that can be played from what has been written. */
    get until() { return until; },
    /** Where the segment index was, renamed to "free" (it lists parts that aren't there yet); -1 = there was none. */
    get sidxAt() { return sidxAt; },
    /** Where the header says how long the whole thing will be: a copy cut short must not claim that. -1 = it doesn't. */
    get mehdAt() { return mehdAt; },
    push(chunk: Uint8Array) {
      let b = chunk;
      if (rest.length) { b = new Uint8Array(rest.length + chunk.length); b.set(rest); b.set(chunk, rest.length); rest = new Uint8Array(0); }
      let i = 0;
      while (i < b.length) {
        if (pass > 0) { const n = Math.min(pass, b.length - i); out(b.slice(i, i + n)); i += n; pass -= n; continue; }
        const x = box(b, i);
        if (x && x.size < x.head) throw new Error(`mp4: zły box ${x.type}`);
        const whole = !x || x.type === 'moov' || x.type === 'moof' || x.type === 'sidx';
        if (!x || (whole && b.length - i < x.size)) { rest = b.slice(i); return; }
        if (!whole) { out(b.slice(i, i + x.head)); i += x.head; pass = x.size - x.head; continue; }
        const u = b.slice(i, i + x.size);
        i += x.size;
        if (x.type === 'moov') {
          const m = find(u, 0, ['trak', 'mdia', 'mdhd']);
          const h = find(u, 0, ['mvex', 'mehd']);
          if (h >= 0 && mehdAt < 0) mehdAt = written + h;
          if (m >= 0) scale = u32(u, m + (u[m + 8] === 1 ? 28 : 20));
        } else if (x.type === 'sidx') {
          sidxAt = written; u.set([102, 114, 101, 101], 4); // "free"
        } else {
          // A new fragment begins: the one before it is whole, and this one's time is where that ends.
          const t = find(u, 0, ['traf', 'tfdt']);
          flush(); inFragment = true;
          if (t >= 0 && scale) until = (u[t + 8] === 1 ? u64(u, t + 12) : u32(u, t + 12)) / scale;
        }
        out(u);
      }
    },
    end() { flush(); if (rest.length) { write(rest); written += rest.length; rest = new Uint8Array(0); } inFragment = false; },
  };
}
