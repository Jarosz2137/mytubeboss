// -webkit-box-reflect: below 10px linear-gradient(transparent 72%, rgba(0,0,0,.28)) in Skia:
// the cover mirrored under itself, only the part next to the edge, fading from .28 to nothing.
import { Canvas, Group, Image, LinearGradient, Mask, Rect, rrect, rect, vec } from '@shopify/react-native-skia';
import { PixelRatio } from 'react-native';

import { isVideoFrame } from './bits';
import { useSkImage } from './useSkImage';

export function Reflection({ uri, size, radius = 12 }: { uri?: string; size: number; radius?: number }) {
  const img = useSkImage(uri, Math.min(1200, Math.round(size * PixelRatio.get())));
  const h = size * .28;
  if (!img) return <Canvas style={{ width: size, height: h, marginTop: 10 }} pointerEvents="none" />;
  return (
    <Canvas style={{ width: size, height: h, marginTop: 10 }} pointerEvents="none">
      <Mask mode="alpha" mask={<Rect x={0} y={0} width={size} height={h}><LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['rgba(0,0,0,0.28)', 'rgba(0,0,0,0)']} /></Rect>}>
        <Group transform={[{ translateY: size }, { scaleY: -1 }]} clip={rrect(rect(0, 0, size, size), radius, radius)}>
          <Image image={img} x={0} y={0} width={size} height={size} fit={isVideoFrame(uri) ? "contain" : "cover"} />
        </Group>
      </Mask>
    </Canvas>
  );
}
