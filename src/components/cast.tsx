import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  measure,
  useAnimatedRef,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Tones } from '@/constants/palette';
import { look, Radius } from '@/constants/theme';

/**
 * What the characters make of the form: they follow the mouse or a finger, read along with the email address, shut
 * their eyes for a password, turn away from one that is shown, and are shocked when it does not work.
 */
export type Mood = 'calm' | 'reading' | 'shut' | 'away' | 'shocked' | 'glad';

type Point = { x: number; y: number };

// Faces are placed on the same 120 x 120 grid as the drawings.
const bodies = {
  house: { source: require('@/assets/art/cast/house.svg'), x: 48, eyes: 61, mouth: 74 },
  milk: { source: require('@/assets/art/cast/milk.svg'), x: 52, eyes: 58, mouth: 73 },
  suitcase: { source: require('@/assets/art/cast/suitcase.svg'), x: 57, eyes: 58, mouth: 76 },
  loaf: { source: require('@/assets/art/cast/loaf.svg'), x: 53, eyes: 57, mouth: 76 },
  lamp: { source: require('@/assets/art/cast/lamp.svg'), x: 60, eyes: 66, mouth: 84 },
};
const lampOff = require('@/assets/art/cast/lamp-off.svg');

const ink = '#12303B';
/** The row is drawn for this width, and made smaller when there is less. */
const fullWidth = 640;
const row: { name: keyof typeof bodies; size: number; overlap: number }[] = [
  { name: 'house', size: 216, overlap: 0 },
  { name: 'milk', size: 186, overlap: 40 },
  { name: 'suitcase', size: 160, overlap: 34 },
  { name: 'loaf', size: 138, overlap: 24 },
];

/**
 * Where the mouse is, or the finger that last touched the page. `touches` goes on what is around it all. Nothing moves
 * for people who want less motion.
 */
export function usePointer() {
  const pointer = useSharedValue<Point | null>(null);
  const still = useReducedMotion();
  useEffect(() => {
    if (Platform.OS !== 'web' || still) return;
    const follow = (e: PointerEvent) => pointer.set({ x: e.clientX, y: e.clientY });
    window.addEventListener('pointermove', follow);
    window.addEventListener('pointerdown', follow);
    return () => {
      window.removeEventListener('pointermove', follow);
      window.removeEventListener('pointerdown', follow);
    };
  }, [pointer, still]);
  const follow = (e: GestureResponderEvent) => pointer.set({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });
  return { pointer, touches: Platform.OS === 'web' || still ? null : { onTouchStart: follow, onTouchMove: follow } };
}

type CastProps = {
  mood: Mood;
  /** How far along the field somebody is typing, from 0 to 1. */
  typed: number;
  /** The form is beside them instead of below. */
  wide: boolean;
  pointer: SharedValue<Point | null>;
};

/** Decoration with a form; screen readers skip it. `width` is how much room there is. */
export function Cast({ width, ...shared }: CastProps & { width: number }) {
  const { wide } = shared;
  const scale = Math.min(1, width / fullWidth);
  // On an iPhone they stand on the card with the form. Elsewhere they have a room of their own, with a lamp.
  const room = look !== 'ios';
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.scene,
        room && { backgroundColor: Tones[look].stage, borderRadius: wide ? 0 : Radius.hero, paddingTop: 28 * scale },
        wide && styles.wide,
      ]}>
      {room ? <View style={[styles.floor, { height: 46 * scale }]} /> : null}
      {room ? (
        <View style={[styles.lamp, { right: wide ? '12%' : 6 }]}>
          {wide ? <View style={styles.cord} /> : null}
          <Character name="lamp" size={(wide ? 170 : 150) * scale} order={4} {...shared} />
        </View>
      ) : null}
      <View style={[styles.row, room && { paddingBottom: 14 * scale, paddingRight: wide ? 0 : 70 * scale }]}>
        {row.map(({ name, size, overlap }, order) =>
          // A narrow room has the lamp where the last one would stand.
          room && !wide && name === 'loaf' ? null : (
            <View key={name} style={{ marginLeft: -overlap * scale }}>
              <Character name={name} size={size * scale} order={order} {...shared} />
            </View>
          ),
        )}
      </View>
    </View>
  );
}

type CharacterProps = CastProps & {
  name: keyof typeof bodies;
  size: number;
  /** They react one after the other. */
  order: number;
};

function Character({ name, size, order, mood, typed, wide, pointer }: CharacterProps) {
  const body = bodies[name];
  const hangs = name === 'lamp';
  const unit = size / 120;
  const place = useAnimatedRef<Animated.View>();
  const still = useReducedMotion();
  const [drawn, setDrawn] = useState(false); // no faces without a body
  const [faceX, faceY] = [body.x * unit, body.eyes * unit];

  // Which way they look, from -1 to 1 both ways.
  const gaze = useDerivedValue<Point>(() => {
    if (mood === 'reading') return wide ? { x: 0.5 + typed / 2, y: hangs ? 0.7 : 0.1 } : { x: typed * 1.6 - 0.8, y: 0.8 };
    if (mood === 'away') return wide ? { x: -1, y: -0.2 } : { x: -0.5, y: -0.9 };
    const at = pointer.get();
    const box = at && mood === 'calm' ? measure(place) : null;
    if (!at || !box) return { x: 0, y: 0 };
    const dx = at.x - (box.pageX + faceX);
    const dy = at.y - (box.pageY + faceY);
    const far = Math.max(Math.sqrt(dx * dx + dy * dy), 140);
    return { x: dx / far, y: dy / far };
  });

  // Blinking, each in their own time.
  const lid = useSharedValue(1);
  useEffect(() => {
    if (still) return;
    const blink = withSequence(withDelay(2400 + order * 900, withTiming(0.1, { duration: 70 })), withTiming(1, { duration: 110 }));
    lid.set(withRepeat(blink, -1));
    return () => cancelAnimation(lid);
  }, [lid, order, still]);

  // Shaking their heads, and hopping.
  const shake = useSharedValue(0);
  const hop = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    if (mood === 'shocked') {
      const turns = [1, -1, 0.7, -0.7, 0].map((turn) => withTiming(turn, { duration: 85 }));
      shake.set(withDelay(order * 45, withSequence(...turns)));
    }
    if (mood === 'glad') hop.set(withDelay(order * 70, withSequence(withTiming(1, { duration: 140 }), withSpring(0, { damping: 9 }))));
  }, [mood, order, shake, hop, still]);

  const lean = (mood === 'reading' && wide ? 4 : mood === 'away' ? -7 : 0) * (hangs ? -1 : 1);
  const stance = useAnimatedStyle(() => ({
    transform: [
      { translateX: shake.get() * 7 * unit },
      { translateY: hop.get() * -14 * unit },
      { rotate: withSpring(`${lean}deg`, { damping: 14 }) },
    ],
  }));

  const eye = 15 * unit;
  const pupil = eye * 0.5;
  const line = Math.max(1.5, 2.2 * unit);
  const reach = (eye - pupil) / 2 - line * 0.8;
  const opened = mood === 'shocked' ? 1.22 : 1;
  const ball = useAnimatedStyle(() => ({ transform: [{ scaleY: lid.get() }, { scale: withSpring(opened) }] }));
  const pupils = useAnimatedStyle(() => ({
    transform: [
      { translateX: withSpring(gaze.get().x * reach, { damping: 20, stiffness: 180 }) },
      { translateY: withSpring(gaze.get().y * reach, { damping: 20, stiffness: 180 }) },
    ],
  }));

  return (
    <Animated.View ref={place} collapsable={false} style={{ width: size, height: size }}>
      <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: hangs ? 'top' : 'bottom' }, !drawn && styles.off, stance]}>
        {hangs && mood !== 'shut' ? <View style={[styles.glow, { width: size, height: size, top: size * 0.12, borderRadius: size / 2 }]} /> : null}
        {/* The lamp goes out for a password. Both are always there, so that neither has to load first. */}
        {hangs ? <Image source={lampOff} style={StyleSheet.absoluteFill} contentFit="contain" accessible={false} /> : null}
        <Image
          source={body.source}
          onLoad={() => setDrawn(true)}
          style={[StyleSheet.absoluteFill, hangs && mood === 'shut' && styles.off]}
          contentFit="contain"
          accessible={false}
        />
        <View style={[styles.eyes, { left: faceX - 20 * unit, top: faceY - eye / 2, width: 40 * unit, height: eye, gap: 3 * unit }]}>
          {['left', 'right'].map((side) =>
            mood === 'shut' ? (
              <Arc key={side} width={eye * 0.9} line={line} />
            ) : (
              <Animated.View key={side} style={[styles.ball, { width: eye, height: eye, borderRadius: eye / 2, borderWidth: line * 0.8 }, ball]}>
                <Animated.View style={[styles.ink, { width: pupil, height: pupil, borderRadius: pupil / 2 }, pupils]} />
              </Animated.View>
            ),
          )}
        </View>
        <View style={[styles.mouth, { left: faceX - 15 * unit, top: (body.mouth - 6) * unit, width: 30 * unit, height: 12 * unit }]}>
          <Mouth mood={mood} unit={unit} line={line} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

function Mouth({ mood, unit, line }: { mood: Mood; unit: number; line: number }) {
  if (mood === 'shocked') return <View style={[styles.ink, { width: 9 * unit, height: 11 * unit, borderRadius: 5 * unit }]} />;
  if (mood === 'away') return <View style={[styles.ink, { width: 5 * unit, height: 5 * unit, borderRadius: 3 * unit }]} />;
  if (mood === 'shut') return <View style={[styles.ink, { width: 9 * unit, height: line, borderRadius: line }]} />;
  if (mood === 'glad') {
    const round = 8 * unit;
    return <View style={[styles.ink, { width: 2 * round, height: round, borderBottomLeftRadius: round, borderBottomRightRadius: round }]} />;
  }
  return <Arc width={14 * unit} line={line} />;
}

/** The bottom of a circle: a smile, or an eye that is shut. */
function Arc({ width, line }: { width: number; line: number }) {
  return (
    <View style={{ width, height: width * 0.36, overflow: 'hidden' }}>
      <View style={[styles.arc, { width, height: width, borderRadius: width / 2, borderWidth: line }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { overflow: 'hidden', justifyContent: 'flex-end', pointerEvents: 'none' },
  wide: { flex: 1, minHeight: 600 },
  floor: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(18, 48, 59, 0.12)' },
  row: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' },
  lamp: { position: 'absolute', top: 0, alignItems: 'center' },
  cord: { width: 4, height: 56, backgroundColor: ink },
  glow: { position: 'absolute', backgroundColor: 'rgba(255, 243, 201, 0.4)' },
  off: { opacity: 0 },
  eyes: { position: 'absolute', flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  ball: { backgroundColor: '#FFFFFF', borderColor: ink, alignItems: 'center', justifyContent: 'center' },
  mouth: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  ink: { backgroundColor: ink },
  arc: { position: 'absolute', bottom: 0, borderColor: ink },
});
