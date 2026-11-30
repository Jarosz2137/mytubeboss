// Boss wordmark: Unbounded 800, "drip" cream with a cyan/magenta split edge, "ring" filled with the
// magenta -> violet -> cyan gradient. SVG because RN text has one shadow and no gradient fill.
// Font is embedded at build time (expo-font plugin): iOS looks it up by PostScript name, Android by file name.
import { Platform } from 'react-native';
import Svg, { Defs, G, LinearGradient, Stop, Text } from 'react-native-svg';

const FONT = Platform.OS === 'ios' ? 'Unbounded-ExtraBold' : 'Unbounded_800ExtraBold';
// Advance widths from the font file (em), minus Boss's -0.045em letter spacing per glyph.
const DRIP = 2.569 - 4 * .045, RING = 2.533 - 4 * .045;

export function Wordmark({ size = 40 }: { size?: number }) {
  const pad = size * .06, base = size * .92, w = (DRIP + RING) * size + pad * 2, h = size * 1.2;
  const rx = pad + DRIP * size, ls = -size * .045, o = size * .05;
  const word = (x: number, fill: string, text: string) =>
    <Text x={x} y={base} fill={fill} fontFamily={FONT} fontSize={size} letterSpacing={ls}>{text}</Text>;
  return (
    <Svg width={w} height={h} accessibilityRole="header" accessibilityLabel="Dripring">
      <Defs>
        <LinearGradient id="wmRing" gradientUnits="userSpaceOnUse" x1={rx} y1={0} x2={rx + RING * size} y2={size * .35}>
          <Stop offset={0} stopColor="#ff10d8" /><Stop offset={0.3} stopColor="#ff10d8" />
          <Stop offset={0.58} stopColor="#a03cff" /><Stop offset={0.88} stopColor="#12f0ff" /><Stop offset={1} stopColor="#12f0ff" />
        </LinearGradient>
      </Defs>
      <G>
        {word(pad - o, '#12f0ff', 'drip')}
        {word(pad + o, '#ff10d8', 'drip')}
        {word(pad, '#fff8ec', 'drip')}
        {word(rx, 'url(#wmRing)', 'ring')}
      </G>
    </Svg>
  );
}
