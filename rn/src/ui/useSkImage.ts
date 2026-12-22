// A Skia image for a cover, sized for its use, freed as soon as the cover changes or the view closes.
// useImage() left every track's full-size cover on the GPU until a garbage collection (graphics memory
// grew with each skip and stayed).
import { Skia, useCanvasRef, type SkImage } from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

const sized = (url: string, px: number) => url.replace(/=w\d+-h\d+[^&?#]*$/, `=w${px}-h${px}`).replace(/=s\d+[^&?#]*$/, `=s${px}`);

export function useSkImage(uri: string | undefined, px: number): SkImage | null {
  const [img, setImg] = useState<SkImage | null>(null);
  useEffect(() => {
    setImg(null);
    if (!uri) return;
    let alive = true, cur: SkImage | null = null;
    let again: ReturnType<typeof setTimeout> | null = null;
    const get = (n: number) => Skia.Data.fromURI(sized(uri, px)).then((d) => {
      const im = Skia.Image.MakeImageFromEncoded(d);
      try { (d as any).dispose?.(); } catch { /* */ }
      if (!alive) { (im as any)?.dispose?.(); return; }
      cur = im; setImg(im);
    }).catch(() => { if (alive && n < 3) again = setTimeout(() => void get(n + 1), n * 1500); }); // no network for a moment
    void get(1);
    return () => {
      alive = false;
      if (again) clearTimeout(again);
      const old = cur;
      // after the canvas has re-rendered without it
      if (old) setTimeout(() => { try { (old as any).dispose?.(); } catch { /* */ } }, 500);
    };
  }, [uri, px]);
  return img;
}

/** For a canvas that draws once and never again: Skia drops a frame it can't show at that moment (no free
 *  surface, app in the background) without retrying, and the canvas stayed empty. Drawn again a little later
 *  and on every return to the app. Give the ref to the canvas; `dep` = what the drawing depends on. */
export function useRedraw(dep: unknown) {
  const ref = useCanvasRef();
  useEffect(() => {
    const draw = () => { try { ref.current?.redraw(); } catch { /* unmounted */ } };
    const ts = [250, 1200].map((ms) => setTimeout(draw, ms));
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') ts.push(setTimeout(draw, 300)); });
    return () => { ts.forEach(clearTimeout); sub.remove(); };
  }, [dep]);
  return ref;
}
