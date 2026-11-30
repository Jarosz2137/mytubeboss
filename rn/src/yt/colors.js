// Pulls 3 vibrant colors out of a cover for the living background, plus an accent for the visual.
import { AlphaType, ColorType, Skia } from '@shopify/react-native-skia';
import { imageBytes } from './yt.js';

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

// The visual's accent ("przełamanie"), hybrid: look at the cover first, then pick the method.
// - colorful cover with a second strong color >= 70 degrees away: use that color, brightened
//   (keeps the artwork's own look, e.g. green type on a magenta cover);
// - washed-out cover (low average saturation): a vivid pop opposite its most saturated hue,
//   because a color taken from a grey cover would be grey too;
// - dark cover with light parts (white type, flowers): a warm cream in their own tint;
// - otherwise the classic complement, which often adds the contrast that does the job.
function accentFor(sorted, total) {
  const avg = (bk) => [bk.r / bk.w, bk.g / bk.w, bk.b / bk.w];
  const hsv = (bk) => rgbToHsv(...avg(bk));
  const colored = sorted.filter((bk) => bk.key !== 'gray');
  const pop = (h) => `hsl(${Math.round((h + 180) % 360)} 95% 62%)`;
  if (!colored.length) return 'hsl(330 95% 62%)';
  const [h0, , v0] = hsv(sorted[0]);
  const dist = (h) => { const x = Math.abs(h - h0) % 360; return Math.min(x, 360 - x); };
  // average saturation over the whole cover (grey buckets count as zero)
  let satSum = 0, wSum = 0;
  for (const bk of sorted) { const [, s] = hsv(bk); satSum += (bk.key === 'gray' ? 0 : s) * bk.w; wSum += bk.w; }
  const coverSat = wSum ? satSum / wSum : 0;
  const vivid = colored.reduce((best, bk) => (hsv(bk)[1] * hsv(bk)[2] > hsv(best)[1] * hsv(best)[2] ? bk : best), colored[0]);
  if (coverSat < 0.3) return pop(hsv(vivid)[0]);
  const [hc] = hsv(colored[0]);
  const second = colored.slice(1).find((bk) => { const [h, s] = hsv(bk); return bk.w / total >= 0.04 && s >= 0.3 && dist(h) >= 70; });
  if (second) return `hsl(${Math.round(hsv(second)[0])} 90% 60%)`;
  const light = sorted.find((bk) => bk.key === 'gray' && hsv(bk)[2] >= 0.5 && bk.w / total >= 0.01);
  if (light && v0 < 0.8) return `hsl(${Math.round(hsv(light)[0])} 45% 90%)`;
  return pop(hc);
}

async function extract(url) {
  const small = url.replace(/=w\d+-h\d+[^&?#]*$/, '=w96-h96').replace(/=s\d+[^&?#]*$/, '=s96');
  const bytes = await imageBytes(small);
  // Same 32x32 sample as Boss's canvas, drawn with Skia on a small CPU surface.
  const N = 32;
  const img = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(bytes));
  if (!img) throw new Error('img decode');
  const surface = Skia.Surface.Make(N, N);
  if (!surface) throw new Error('surface');
  surface.getCanvas().drawImageRect(img, Skia.XYWHRect(0, 0, img.width(), img.height()), Skia.XYWHRect(0, 0, N, N), Skia.Paint());
  surface.flush();
  const d = surface.makeImageSnapshot().readPixels(0, 0, { width: N, height: N, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul });
  if (!d) throw new Error('pixels');
  {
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

