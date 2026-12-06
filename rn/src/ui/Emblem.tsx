// Dripring emblem as in Boss: thin conic-like ring at half opacity, DR letters, and the generated
// wave across them (edges faded). On home the wave takes the playing cover's colors, letters stay brand.
// Static for now; beat-driven expansion comes with native BEAT.
import { Image } from 'expo-image';
import { useEffect } from 'react';
import { Animated, Platform, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Mask, Path, Rect, Stop } from 'react-native-svg';

import { WAVE_BITS, WAVE_LAYERS } from './emblemWave';
import { kick, useKick } from './kick';
import Reanimated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { beatKick } from './beatClock';

const ASPECT = 541 / 640;
const ANDROID = Platform.OS === 'android';

export function Emblem({ size = 112, c1, c2, c3, beat = false }: { size?: number; c1?: string; c2?: string; c3?: string; beat?: boolean }) {
  const k = useKick();
  const kickStyle = useAnimatedStyle(() => (ANDROID ? {} : { transform: [{ scaleY: beat ? interpolate(beatKick.value, [0, 1], [1, 1.6]) : 1 }] }), [beat]);
  // WORKAROUND(android-pulse-js): Android takes the kick from JS (src/ui/kick.ts).
  const Box = (ANDROID ? Animated.View : Reanimated.View) as typeof Animated.View;
  const boxStyle = ANDROID ? { transform: [{ scaleY: beat ? kick.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) : 1 }] } : kickStyle;
  useEffect(() => { if (!beat) return; k.start(); return k.stop; }, [beat]);
  const art = size * .88, artH = art * ASPECT;
  const waveW = art * 1.18, waveH = artH * .5;
  const fills = c1 && c2 && c3 ? [c3, c2, c1, c2] : null;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} style={{ position: 'absolute', opacity: .5 }}>
        <Defs>
          <LinearGradient id="embRing" x1="0" y1="0" x2="1" y2="1">
            <Stop offset={0} stopColor="#ff2e88" /><Stop offset={0.25} stopColor="#ffd23f" />
            <Stop offset={0.5} stopColor="#2ee6d6" /><Stop offset={0.75} stopColor="#7b5cff" /><Stop offset={1} stopColor="#ff2e88" />
          </LinearGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2 * .97} stroke="url(#embRing)" strokeWidth={size * .015} fill="none" />
      </Svg>
      <View style={{ width: art, height: artH }}>
        <Image source={require('../../assets/brand/dr-letters.webp')} style={{ width: art, height: artH }} contentFit="contain" />
        <Box renderToHardwareTextureAndroid style={[{ position: 'absolute', left: -art * .09, top: artH * .44 - waveH / 2, width: waveW, height: waveH }, boxStyle as object]}>
        <Svg width={waveW} height={waveH} viewBox="0 0 400 100" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="embFade" x1="0" y1="0" x2="1" y2="0">
              <Stop offset={0} stopColor="#fff" stopOpacity={0} /><Stop offset={0.14} stopColor="#fff" />
              <Stop offset={0.86} stopColor="#fff" /><Stop offset={1} stopColor="#fff" stopOpacity={0} />
            </LinearGradient>
            <Mask id="embMask"><Rect x="0" y="0" width="400" height="100" fill="url(#embFade)" /></Mask>
          </Defs>
          <G mask="url(#embMask)">
            {WAVE_LAYERS.map((l: { d: string; fill: string }, i: number) => (
              <Path key={i} d={l.d} fill={fills?.[i] || l.fill} stroke={i === 0 ? '#0d0820' : 'none'} strokeWidth={1} />
            ))}
            {WAVE_BITS.filter((b: { x: number }) => b.x < 400).map((b: { x: number; y: number; s: number; fill: string }, i: number) => (
              <Rect key={i} x={b.x} y={b.y} width={b.s} height={b.s * 1.6} fill={b.fill} />
            ))}
          </G>
        </Svg>
        </Box>
      </View>
    </View>
  );
}
