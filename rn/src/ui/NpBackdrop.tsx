// Boss .np-bg / .np-grain in Skia: cover blown up to 140% (inset -20%, scale 1.2), heavily blurred
// (Boss bakes it 6x6 -> 48x48), filter saturate(1.8) brightness(.55), opacity .55 on black; film
// grain = turbulence noise at .05 (Boss 160px feTurbulence .9). Static: drawn once per cover.
import { Blur, Canvas, ColorMatrix, Fill, Group, Image, Rect, Turbulence } from '@shopify/react-native-skia';

import { useSkImage } from './useSkImage';

const S = 1.8, B = .55;
// saturate(1.8) then brightness(.55), as one 4x5 colour matrix
const MATRIX = [
  (.213 + .787 * S) * B, (.715 - .715 * S) * B, (.072 - .072 * S) * B, 0, 0,
  (.213 - .213 * S) * B, (.715 + .285 * S) * B, (.072 - .072 * S) * B, 0, 0,
  (.213 - .213 * S) * B, (.715 - .715 * S) * B, (.072 + .928 * S) * B, 0, 0,
  0, 0, 0, 1, 0,
];

export function NpBackdrop({ uri, width, height }: { uri?: string; width: number; height: number }) {
  // Blurred to a wash anyway: a small cover is enough (Boss bakes it from 6x6).
  const img = useSkImage(uri, 96);
  const side = Math.max(width, height) * 1.4 * 1.2;
  return (
    <Canvas style={{ position: 'absolute', left: 0, top: 0, width, height }} pointerEvents="none">
      <Fill color="#000" />
      {img && (
        <Group opacity={.55}>
          <Image image={img} x={(width - side) / 2} y={(height - side) / 2} width={side} height={side} fit="cover">
            <Blur blur={Math.max(width, height) / 9} mode="clamp" />
            <ColorMatrix matrix={MATRIX} />
          </Image>
        </Group>
      )}
    </Canvas>
  );
}

export function Grain({ width, height }: { width: number; height: number }) {
  return (
    <Canvas style={{ position: 'absolute', left: 0, top: 0, width, height }} pointerEvents="none">
      <Rect x={0} y={0} width={width} height={height} opacity={.05}>
        <Turbulence freqX={.9} freqY={.9} octaves={2} />
      </Rect>
    </Canvas>
  );
}
