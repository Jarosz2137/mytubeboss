// Boss .np-bg / .np-grain in Skia: cover blown up to 140% (inset -20%, scale 1.2), heavily blurred
// (Boss bakes it 6x6 -> 48x48), filter saturate(1.8) brightness(.55), opacity .55 on black; film
// grain = turbulence noise at .05 (Boss 160px feTurbulence .9). Static: drawn once per cover.
import { Blur, Canvas, ColorMatrix, Fill, Group, Image, Rect, Turbulence } from '@shopify/react-native-skia';

import { useRedraw, useSkImage } from './useSkImage';

const S = 1.8, B = .55;
// saturate(1.8) then brightness(.55), as one 4x5 colour matrix
const MATRIX = [
  (.213 + .787 * S) * B, (.715 - .715 * S) * B, (.072 - .072 * S) * B, 0, 0,
  (.213 - .213 * S) * B, (.715 + .285 * S) * B, (.072 - .072 * S) * B, 0, 0,
  (.213 - .213 * S) * B, (.715 - .715 * S) * B, (.072 + .928 * S) * B, 0, 0,
  0, 0, 0, 1, 0,
];

// Drawn at 1/4 size and scaled up: it is a blur, so it looks the same, but its GPU surfaces and the
// blur's scratch textures are 16x smaller (full-screen ones made graphics memory climb with every
// trip to the background and back).
const BK = 4;
export function NpBackdrop({ uri, width, height }: { uri?: string; width: number; height: number }) {
  // Blurred to a wash anyway: a small cover is enough (Boss bakes it from 6x6).
  const img = useSkImage(uri, 96);
  const ref = useRedraw(img);
  const w = Math.ceil(width / BK), h = Math.ceil(height / BK); // whole points: Skia cuts a surface to them, which left a dark line at the edge
  const side = Math.max(w, h) * 1.4 * 1.2;
  return (
    <Canvas ref={ref} style={{ position: 'absolute', left: (width - w) / 2, top: (height - h) / 2, width: w, height: h, transform: [{ scale: BK }] }} pointerEvents="none">
      <Fill color="#000" />
      {img && (
        <Group opacity={.55}>
          <Image image={img} x={(w - side) / 2} y={(h - side) / 2} width={side} height={side} fit="cover">
            <Blur blur={Math.max(w, h) / 9} mode="clamp" />
            <ColorMatrix matrix={MATRIX} />
          </Image>
        </Group>
      )}
    </Canvas>
  );
}

// Grain at half size and scaled up (4x smaller surface); noise frequency doubled so the grain keeps its size.
const GK = 2;
export function Grain({ width, height }: { width: number; height: number }) {
  const w = Math.ceil(width / GK), h = Math.ceil(height / GK);
  const ref = useRedraw(w);
  return (
    <Canvas ref={ref} style={{ position: 'absolute', left: (width - w) / 2, top: (height - h) / 2, width: w, height: h, transform: [{ scale: GK }] }} pointerEvents="none">
      <Rect x={0} y={0} width={w} height={h} opacity={.05}>
        <Turbulence freqX={.9 * GK} freqY={.9 * GK} octaves={2} />
      </Rect>
    </Canvas>
  );
}
