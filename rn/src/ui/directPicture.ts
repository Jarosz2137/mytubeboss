// WORKAROUND(skia-direct): see docs/WORKAROUNDS.md.
// A canvas that shows pictures recorded on the UI thread, handed straight to its native view.
// The usual way, <Picture picture={sharedValue} />, goes through a Reanimated mapper tied to one recording of the
// canvas: when that link broke (24.12, iPhone: wave and scene empty on the first song) nothing was drawn until React
// rendered the canvas again. Here every frame replaces what the view holds, so a lost one is made up by the next.
import { useEffect } from 'react';
import { useCanvasRef, type SkPicture } from '@shopify/react-native-skia';
import { useSharedValue } from 'react-native-reanimated';

import { record } from '../store/log';

// Installed by the Skia import above. A module constant, as in Skia's own Container: worklets take it with them.
const viewApi = (globalThis as any).SkiaViewApi as {
  setJsiProperty: (id: number, name: 'picture', value: SkPicture) => void;
  size: (id: number) => { width: number; height: number };
};

/** Shows the picture and frees our handle to it: the view keeps its own. */
export function show(id: number, picture: SkPicture) {
  'worklet';
  viewApi.setJsiProperty(id, 'picture', picture);
  picture.dispose?.();
}

/** `ref` for the <Canvas>, `id` for show() (0 until it is mounted). */
export function useDirectCanvas(name: string) {
  const ref = useCanvasRef();
  const id = useSharedValue(0);
  useEffect(() => {
    const n = ref.current?.getNativeId() ?? 0;
    id.value = n;
    // For the log: a view of no size on the native side draws nothing, whatever it is given.
    const t = setTimeout(() => { try { const s = viewApi.size(n); record(`[visual] ${name}: view ${n}, ${Math.round(s.width)}x${Math.round(s.height)}`, true); } catch { /* */ } }, 1500);
    return () => { clearTimeout(t); id.value = 0; };
  }, [id, name, ref]);
  return { ref, id };
}
