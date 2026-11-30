// Dripring emblem as in Boss: the DR letters inside a thin, quiet gradient ring.
// Static for now; it starts reacting to beats once BEAT (step 4 of the plan) runs natively.
import { Image } from 'expo-image';
import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

export function Emblem({ size = 112, c1 = '#ff2e88', c2 = '#2ee6d6', c3 = '#7b5cff' }: { size?: number; c1?: string; c2?: string; c3?: string }) {
  const r = size / 2 - 2;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} style={{ position: 'absolute', opacity: .5 }}>
        <Defs>
          <LinearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={c1} /><Stop offset=".5" stopColor={c3} /><Stop offset="1" stopColor={c2} />
          </LinearGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="url(#ring)" strokeWidth={2.5} fill="none" />
      </Svg>
      <Image source={require('../../assets/brand/dr-letters.webp')} style={{ width: size * .78, height: size * .66 }} contentFit="contain" />
    </View>
  );
}
