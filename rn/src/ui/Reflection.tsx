// -webkit-box-reflect: below 10px linear-gradient(transparent 72%, rgba(0,0,0,.28)) in Skia:
// the cover mirrored under itself, only the part next to the edge, fading from .28 to nothing.
import { Canvas, Group, Image, LinearGradient, Mask, Rect, rrect, rect, vec } from '@shopify/react-native-skia';
import type React from 'react';
import MaskedViewRaw from '@react-native-masked-view/masked-view';
import { LinearGradient as Fade } from 'expo-linear-gradient';
import { PixelRatio, Platform, View } from 'react-native';

import { Cover, isVideoFrame } from './bits';
import { useRedraw, useSkImage } from './useSkImage';

const MaskedView = MaskedViewRaw as unknown as React.ComponentType<{ style?: object; maskElement: React.ReactElement; children?: React.ReactNode }>;

// iOS: the cover view itself, upside down behind a fading mask. The Skia version draws once, from its own
// download of the cover: a lost frame or a failed download left no reflection until the next track.
export function Reflection(p: { uri?: string; size: number; radius?: number }) {
  return Platform.OS === 'ios' ? <Mirrored {...p} /> : <SkReflection {...p} />;
}
function Mirrored({ uri, size, radius = 12 }: { uri?: string; size: number; radius?: number }) {
  const h = size * .28;
  return (
    <MaskedView style={{ width: size, height: h, marginTop: 10 }} maskElement={<Fade colors={['rgba(0,0,0,.28)', 'rgba(0,0,0,0)']} style={{ width: size, height: h }} />}>
      <View style={{ width: size, height: h, overflow: 'hidden' }}>
        <View style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden', transform: [{ scaleY: -1 }] }}><Cover uri={uri} size={size} radius={radius} /></View>
      </View>
    </MaskedView>
  );
}

function SkReflection({ uri, size, radius = 12 }: { uri?: string; size: number; radius?: number }) {
  const img = useSkImage(uri, Math.min(1200, Math.round(size * PixelRatio.get())));
  const ref = useRedraw(img);
  const h = size * .28;
  if (!img) return <Canvas ref={ref} style={{ width: size, height: h, marginTop: 10 }} pointerEvents="none" />;
  return (
    <Canvas ref={ref} style={{ width: size, height: h, marginTop: 10 }} pointerEvents="none">
      <Mask mode="alpha" mask={<Rect x={0} y={0} width={size} height={h}><LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['rgba(0,0,0,0.28)', 'rgba(0,0,0,0)']} /></Rect>}>
        <Group transform={[{ translateY: size }, { scaleY: -1 }]} clip={rrect(rect(0, 0, size, size), radius, radius)}>
          <Image image={img} x={0} y={0} width={size} height={size} fit={isVideoFrame(uri) ? "contain" : "cover"} />
        </Group>
      </Mask>
    </Canvas>
  );
}
