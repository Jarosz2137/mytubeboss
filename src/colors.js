// Pulls 3 vibrant colors out of a cover for the living background, plus an accent for the visual.
import { useEffect, useState } from 'react';
import { imageObjectUrl } from './yt.js';

const cache = new Map();
const resolved = new Map();

function rgbToHsv(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max ? d / max : 0, max / 255];
}

// The visual's accent ("przełamanie"): a color that is on the cover but far from its dominant hue,
// so lines and particles look like part of the artwork instead of a stranger next to it.
// 1) a second strong cover color at least 70 degrees away, brightened;
// 2) otherwise the cover's light parts (white text, flowers) as a warm cream;
// 3) otherwise a neighbouring hue (never the opposite side of the wheel, which looks pasted on).
function accentFor(sorted, total) {
  const avg = (bk) => [bk.r / bk.w, bk.g / bk.w, bk.b / bk.w];
  const colored = sorted.filter((bk) => bk.key !== 'gray');
  if (!colored.length) return 'hsl(40 60% 88%)';
  const [h0] = rgbToHsv(...avg(colored[0]));
  const dist = (h) => { const x = Math.abs(h - h0) % 360; return Math.min(x, 360 - x); };
  const second = colored.slice(1).find((bk) => {
    const [h, s] = rgbToHsv(...avg(bk));
    return bk.w / total >= 0.04 && s >= 0.3 && dist(h) >= 70;
  });
  if (second) { const [h] = rgbToHsv(...avg(second)); return `hsl(${Math.round(h)} 90% 60%)`; }
  const light = sorted.find((bk) => bk.key === 'gray' && rgbToHsv(...avg(bk))[2] >= 0.5 && bk.w / total >= 0.01);
  if (light) { const [hl] = rgbToHsv(...avg(light)); return `hsl(${Math.round(hl)} 45% 90%)`; } // cream in the light parts' own tint
  return `hsl(${Math.round((h0 + 30) % 360)} 95% 65%)`;
}

async function extract(url) {
  const small = url.replace(/=w\d+-h\d+[^&?#]*$/, '=w96-h96').replace(/=s\d+[^&?#]*$/, '=s96');
  const src = await imageObjectUrl(small);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const N = 32;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, N, N);
    const d = ctx.getImageData(0, 0, N, N).data;
    const buckets = new Map();
    let total = 0;
    for (let i = 0; i < d.length; i += 4) {
      const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
      const [h, sat, val] = rgbToHsv(r, g, b);
      const key = sat < 0.18 ? 'gray' : Math.round(h / 30) % 12;
      const w = sat < 0.18 ? 0.25 : 0.4 + sat * val;
      const bk = buckets.get(key) || { key, r: 0, g: 0, b: 0, w: 0 };
      bk.r += r * w; bk.g += g * w; bk.b += b * w; bk.w += w;
      buckets.set(key, bk);
      total += w;
    }
    const sorted = [...buckets.values()].sort((a, b) => b.w - a.w);
    const cols = sorted.slice(0, 3).map((bk) => [bk.r / bk.w, bk.g / bk.w, bk.b / bk.w].map(Math.round));
    while (cols.length < 3) cols.push(cols[0] || [255, 45, 85]);
    return [...cols.map(([r, g, b]) => `rgb(${r}, ${g}, ${b})`), accentFor(sorted, total)];
  } finally {
    URL.revokeObjectURL(src);
  }
}

export function coverColors(url) {
  if (!url) return Promise.resolve(null);
  if (cache.has(url)) { const hit=cache.get(url); cache.delete(url); cache.set(url,hit); return hit; }
  const job=extract(url).then(cols => { if (cache.get(url) === job) resolved.set(url, cols); return cols; }).catch(()=>{ if(cache.get(url)===job) cache.delete(url); return null; });
  cache.set(url,job);
  while(cache.size>128) { const key=cache.keys().next().value; cache.delete(key); resolved.delete(key); }
  return job;
}

export function useCoverColors(url) {
  const [cols, setCols] = useState(() => resolved.get(url) || null);
  useEffect(() => {
    let alive = true;
    coverColors(url).then((c) => alive && setCols(c));
    return () => { alive = false; };
  }, [url]);
  return resolved.get(url) || cols;
}
