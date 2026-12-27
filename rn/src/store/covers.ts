// Covers of clips (i.ytimg frames), made once and kept as files: the whole picture instead of the zoomed-in one YouTube
// Music points to, without the black bars that a square cover has when it was uploaded as a clip. The player and the
// lock screen show the same file.
import { AlphaType, ColorType, ImageFormat, Skia } from '@shopify/react-native-skia';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';

import { withoutBars } from '../lib/bars';
import * as player from '../player/player';
import { record } from './log';

export type Made = { uri: string; aspect: number };
export const clipOf = (uri?: string) => uri?.match(/i\.ytimg\.com\/vi(?:_webp)?\/([\w-]{11})\//)?.[1];
const dir = new Directory(Paths.cache, 'covers2'); // the first ones lost the top and bottom of 4:3 clips
const made = new Map<string, Made>(), KEEP = 300;
try { const old = new Directory(Paths.cache, 'covers'); if (old.exists) old.delete(); } catch { /* */ }
try {
  dir.create({ intermediates: true, idempotent: true });
  const files = dir.list().filter((f): f is File => f instanceof File && f.name.endsWith('.jpg'));
  const spare = files.length - KEEP;
  if (spare > 0) files.map((f) => ({ f, t: f.modificationTime || 0 })).sort((a, b) => a.t - b.t).slice(0, spare + 50).forEach(({ f }) => { files.splice(files.indexOf(f), 1); f.delete(); });
  for (const f of files) { const m = f.name.match(/^([\w-]{11})\.(\d+)x(\d+)\.jpg$/); if (m) made.set(m[1], { uri: f.uri, aspect: +m[2] / +m[3] }); }
} catch { /* made again when needed */ }

const free = (...xs: unknown[]) => xs.forEach((x) => { try { (x as any)?.dispose?.(); } catch { /* */ } });
async function make(id: string): Promise<Made | null> {
  // The big ones don't exist for every clip (404). sddefault and hqdefault are 4:3: a wide clip has black bars above
  // and below there, an old 4:3 clip fills them whole. Never cut to 16:9 blindly, only bars that are really there.
  let bytes: Uint8Array | null = null;
  for (const name of ['maxresdefault', 'hq720', 'sddefault', 'hqdefault']) {
    const r = await fetch(`https://i.ytimg.com/vi/${id}/${name}.jpg`);
    if (r.ok) { bytes = new Uint8Array(await r.arrayBuffer()); break; }
    if (r.status !== 404) return null;
  }
  if (!bytes) return null;
  const data = Skia.Data.fromBytes(bytes), img = Skia.Image.MakeImageFromEncoded(data);
  if (!img) { free(data); return null; }
  const W = img.width(), H = img.height();
  const w = 160, h = Math.round(w * H / W), paint = Skia.Paint(), small = Skia.Surface.Make(w, h);
  small?.getCanvas().drawImageRect(img, Skia.XYWHRect(0, 0, W, H), Skia.XYWHRect(0, 0, w, h), paint);
  small?.flush();
  const px = small?.makeImageSnapshot().readPixels(0, 0, { width: w, height: h, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul });
  const cut = px ? withoutBars(px as Uint8Array, w, h) : { x: 0, y: 0, w: 1, h: 1 };
  const cw = Math.round(cut.w * W), ch = Math.round(cut.h * H), out = Skia.Surface.Make(cw, ch);
  out?.getCanvas().drawImageRect(img, Skia.XYWHRect(cut.x * W, cut.y * H, cw, ch), Skia.XYWHRect(0, 0, cw, ch), paint);
  out?.flush();
  const jpg = out?.makeImageSnapshot().encodeToBytes(ImageFormat.JPEG, 90);
  free(data, img, small, out);
  if (!jpg?.length) return null;
  const f = new File(dir, `${id}.${cw}x${ch}.jpg`);
  if (f.exists) f.delete();
  await f.write(jpg);
  if (cut.w < 1 || cut.h < 1) record(`[cover] ${id}: bars cut off, ${cw}x${ch} of ${W}x${H}`);
  return { uri: f.uri, aspect: cw / ch };
}

const subs = new Set<(id: string) => void>(), busy = new Map<string, Promise<void>>(), tried = new Map<string, number>();
let line: Promise<unknown> = Promise.resolve(); // one at a time: decoding a frame takes the JS thread for a moment
/** The finished cover, or null while it is being made (`subs` hear when it is there). */
function cover(id: string): Made | null {
  const m = made.get(id);
  if (m) return m;
  if (!busy.has(id) && Date.now() - (tried.get(id) || 0) > 30000) {
    const job = line.then(() => make(id)).then((x) => { if (x) { made.set(id, x); subs.forEach((f) => f(id)); } })
      .catch((e) => record(`[cover] ${id}: ${e?.message || e}`)).then(() => { busy.delete(id); tried.set(id, Date.now()); });
    busy.set(id, job); line = job;
  }
  return null;
}
/** `ask` = make it when it isn't there; otherwise only one made before is used. */
export function useMade(uri: string | undefined, ask: boolean): Made | null {
  const id = clipOf(uri), [, redraw] = useState(0);
  useEffect(() => {
    if (!id) return;
    const f = (x: string) => { if (x === id) redraw((n) => n + 1); };
    subs.add(f);
    if (ask) cover(id);
    return () => { subs.delete(f); };
  }, [id, ask]);
  return (id && made.get(id)) || null;
}
// The lock screen: the finished file, or the address as it was until that is ready.
player.setCoverOf((uri) => { const id = clipOf(uri); return (id && cover(id)?.uri) || uri; });
subs.add((id) => { if (clipOf(player.sounding()?.artworkUrl) === id) player.restoreLockScreen(); });
