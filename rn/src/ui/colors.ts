// Cover palette for the UI: the engine runs Boss's colors.js (same buckets, same hybrid accent).
// Smart accent ("przełamanie z okładki") is a hidden switch; off = classic complement, as in Boss.
import { useEffect, useState } from 'react';

import { engine } from '../engine/engine';

export type Palette = { c1: string; c2: string; c3: string; accent: string };
const cache = new Map<string, Promise<Palette | null>>();
let smart = false;
export const smartAccentOn = () => smart;
let flagLoaded = false;

function toRgb(css: string): [number, number, number] {
  let m = css.match(/rgb\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/);
  if (m) return [+m[1], +m[2], +m[3]];
  m = css.match(/hsl\(\s*([\d.]+)[ ,]+([\d.]+)%[ ,]+([\d.]+)%/);
  if (m) {
    const h = +m[1] / 360, s = +m[2] / 100, l = +m[3] / 100;
    const f = (n: number) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }
  return [255, 46, 136];
}
const hex = ([r, g, b]: number[]) => '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('');
function complement(css: string) {
  const [r, g, b] = toRgb(css).map((x) => x / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b); let h = 0; const d = max - min;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return hex(toRgb(`hsl(${(h * 60 + 360 + 180) % 360} 95% 62%)`));
}

export function coverPalette(url?: string): Promise<Palette | null> {
  if (!url) return Promise.resolve(null);
  if (!cache.has(url)) {
    cache.set(url, engine.call<string[] | null>('coverColors', url).then((cols) => {
      if (!cols) return null;
      return { c1: hex(toRgb(cols[0])), c2: hex(toRgb(cols[1])), c3: hex(toRgb(cols[2])), accent: smart && cols[3] ? hex(toRgb(cols[3])) : complement(cols[0]) };
    }).catch(() => null));
    if (cache.size > 128) cache.delete(cache.keys().next().value as string);
  }
  return cache.get(url)!;
}

export async function loadFlags() {
  if (flagLoaded) return;
  flagLoaded = true;
  smart = await engine.call<boolean>('getFlag', 'smartAccent').catch(() => false);
}
export async function toggleSmartAccent() {
  smart = await engine.call<boolean>('toggleFlag', 'smartAccent');
  cache.clear();
  return smart;
}

export function usePalette(url?: string) {
  const [p, setP] = useState<Palette | null>(null);
  useEffect(() => { let alive = true; void coverPalette(url).then((x) => alive && setP(x)); return () => { alive = false; }; }, [url]);
  return p;
}

/** Hue/lightness shift of a hex color (Boss --cx2 = accent with hue -20, lightness -6). */
export function shiftHex(hexIn: string, dh: number, dl: number) {
  const n = parseInt(hexIn.slice(1), 16), r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  let h = 0; const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return hex(toRgb(`hsl(${(h * 60 + dh + 360) % 360} ${s * 100}% ${Math.max(0, l * 100 + dl)}%)`));
}
