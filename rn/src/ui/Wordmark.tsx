import { Text } from 'react-native';

import { C } from './theme';

// "drip" cream + "ring" neon, Unbounded 800 like Boss; cyan/magenta edge as a soft shadow (RN has one shadow).
export function Wordmark({ size = 40 }: { size?: number }) {
  return (
    <Text style={{ fontFamily: 'Unbounded_800ExtraBold', fontSize: size, letterSpacing: -size * .045, color: C.text, textShadowColor: '#12f0ff', textShadowOffset: { width: -size * .04, height: 0 }, textShadowRadius: 0 }}
      accessibilityRole="header" accessibilityLabel="Dripring">
      drip<Text style={{ color: '#ff10d8', textShadowColor: '#12f0ff' }}>ring</Text>
    </Text>
  );
}
