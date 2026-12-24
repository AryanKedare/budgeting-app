import { use, type PropsWithChildren } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useReducedMotion } from 'react-native-reanimated';

import { Art, type ArtName } from '@/components/household-art';
import { ReceiptDemo } from '@/components/receipt-demo';
import { Moving, ScrollOffset } from '@/components/scroll-motion';
import { Vivid } from '@/constants/palette';

/** Two coloured sheets lying askew under something, which needs the same corners. */
export function Sheets({ radius, turn, style, children }: PropsWithChildren<{ radius: number; turn: number; style?: StyleProp<ViewStyle> }>) {
  return (
    <View style={style}>
      <Sheet color={Vivid.sun} radius={radius} turn={-turn} />
      <Sheet color={Vivid.coral} radius={radius} turn={turn * 0.6} />
      {children}
    </View>
  );
}

/** Slides back under the front one as the page scrolls away, and fans out when the page is pulled down. */
function Sheet({ color, radius, turn }: { color: string; radius: number; turn: number }) {
  const offset = use(ScrollOffset);
  const still = useReducedMotion() || !offset;
  const fan = useAnimatedStyle(() => ({
    transform: [{ rotate: `${still ? turn : interpolate(offset.get(), [-160, 0, 700], [turn * 2, turn, turn * 0.2], Extrapolation.CLAMP)}deg` }],
  }));
  return <Animated.View aria-hidden style={[StyleSheet.absoluteFill, { backgroundColor: color, borderRadius: radius }, fan]} />;
}

/** Around the receipt on a big screen. Each drifts at its own speed. */
const around: { name: ArtName; size: number; turn: number; drift: number; at: ViewStyle }[] = [
  { name: 'milk', size: 190, turn: -10, drift: 60, at: { left: '6%', top: '7%' } },
  { name: 'key', size: 130, turn: 14, drift: 130, at: { left: '20%', top: '43%' } },
  { name: 'pizza', size: 190, turn: -16, drift: 80, at: { left: '4%', bottom: '6%' } },
  { name: 'house', size: 200, turn: 7, drift: 45, at: { right: '5%', top: '6%' } },
  { name: 'coin', size: 120, turn: -8, drift: 140, at: { right: '21%', top: '45%' } },
  { name: 'suitcase', size: 190, turn: 10, drift: 70, at: { right: '5%', bottom: '6%' } },
];
const shelf: { name: ArtName; turn: number }[] = [
  { name: 'milk', turn: -8 },
  { name: 'pizza', turn: 10 },
  { name: 'house', turn: 6 },
];

/** The example receipt on its coloured sheets, which straighten as they scroll into view. */
export function Stage({ wide = false }: { wide?: boolean }) {
  const radius = wide ? 40 : 32;
  return (
    <Sheets radius={radius} turn={2.5}>
      <Moving from={{ turn: wide ? -7 : -4, scale: 0.94 }} until={0.7}>
        <View style={[styles.stage, wide && styles.stageWide, { borderRadius: radius }]}>
          {wide ? (
            around.map(({ name, size, turn, drift, at }) => (
              <Moving key={name} from={{ y: drift, turn: turn * 2.5 }} to={{ y: -drift / 2, turn }} until={1.2} style={[styles.thing, at]}>
                <Art name={name} size={size} />
              </Moving>
            ))
          ) : (
            <View style={styles.shelf}>
              {shelf.map(({ name, turn }) => (
                <Moving key={name} from={{ y: 26, turn: -turn * 2 }} to={{ turn }} until={0.8}>
                  <Art name={name} size={92} />
                </Moving>
              ))}
            </View>
          )}
          <View style={wide ? styles.receipt : styles.receiptSmall}>
            <ReceiptDemo />
          </View>
        </View>
      </Moving>
    </Sheets>
  );
}

const styles = StyleSheet.create({
  stage: { backgroundColor: Vivid.stage, borderCurve: 'continuous', paddingVertical: 28, alignItems: 'center', gap: 16 },
  stageWide: { paddingVertical: 64 },
  thing: { position: 'absolute' },
  shelf: { flexDirection: 'row', gap: 12 },
  receipt: { width: 420 },
  receiptSmall: { width: '100%', maxWidth: 420, paddingHorizontal: 12 },
});
