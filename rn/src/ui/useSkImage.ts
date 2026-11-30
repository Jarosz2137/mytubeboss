// A Skia image for a cover, sized for its use, freed as soon as the cover changes or the view closes.
// useImage() left every track's full-size cover on the GPU until a garbage collection (graphics memory
// grew with each skip and stayed).
import { Skia, type SkImage } from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';

const sized = (url: string, px: number) => url.replace(/=w\d+-h\d+[^&?#]*$/, `=w${px}-h${px}`).replace(/=s\d+[^&?#]*$/, `=s${px}`);

export function useSkImage(uri: string | undefined, px: number): SkImage | null {
  const [img, setImg] = useState<SkImage | null>(null);
  useEffect(() => {
    setImg(null);
    if (!uri) return;
    let alive = true, cur: SkImage | null = null;
    Skia.Data.fromURI(sized(uri, px)).then((d) => {
      const im = Skia.Image.MakeImageFromEncoded(d);
      try { (d as any).dispose?.(); } catch { /* */ }
      if (!alive) { (im as any)?.dispose?.(); return; }
      cur = im; setImg(im);
    }).catch(() => {});
    return () => {
      alive = false;
      const old = cur;
      // after the canvas has re-rendered without it
      if (old) setTimeout(() => { try { (old as any).dispose?.(); } catch { /* */ } }, 500);
    };
  }, [uri, px]);
  return img;
}
