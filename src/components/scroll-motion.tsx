import { createContext, use, type PropsWithChildren } from 'react';
import { StyleSheet, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  clamp,
  interpolate,
  measure,
  useAnimatedRef,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

/** How far the page is scrolled. `Screen` provides it. */
export const ScrollOffset = createContext<SharedValue<number> | null>(null);

type Pose = { x?: number; y?: number; /** Degrees. */ turn?: number; scale?: number };

type MovingProps = PropsWithChildren<{
  /** How it lies when it comes in at the bottom of the window. */
  from: Pose;
  /** How it ends up. By default, as it would be without any of this. */
  to?: Pose;
  /** How far up the window it is by then: 0.5 is half-way, and more than 1 keeps it moving until it has left. */
  until?: number;
  style?: StyleProp<ViewStyle>;
}>;

/**
 * Moves with the page as it scrolls. It only shifts and turns, and never fades, so nothing is ever hidden if it does
 * not run. For people who ask their device for less motion, it is simply where it ends up.
 */
export function Moving({ from, to = {}, until = 0.5, style, children }: MovingProps) {
  const offset = use(ScrollOffset);
  const place = useAnimatedRef<Animated.View>();
  // Its place on the page can change without scrolling, and is not known before the first layout.
  const layouts = useSharedValue(0);
  const { height } = useWindowDimensions();
  const still = useReducedMotion() || !offset;
  const [x0, y0, turn0, scale0] = [from.x ?? 0, from.y ?? 0, from.turn ?? 0, from.scale ?? 1];
  const [x1, y1, turn1, scale1] = [to.x ?? 0, to.y ?? 0, to.turn ?? 0, to.scale ?? 1];

  const pose = useAnimatedStyle(() => {
    let progress = still ? 1 : 0;
    // Reading the offset is what makes this run again on every scroll.
    if (!still && layouts.get() > 0 && Number.isFinite(offset.get())) {
      const box = measure(place);
      if (box) progress = clamp((height - box.pageY) / (height * until), 0, 1);
    }
    const between = (a: number, b: number) => interpolate(progress, [0, 1], [a, b]);
    return {
      transform: [
        { translateX: between(x0, x1) },
        { translateY: between(y0, y1) },
        { rotate: `${between(turn0, turn1)}deg` },
        { scale: between(scale0, scale1) },
      ],
    };
  });

  // Two boxes: the outer one stays where it is, so that moving does not change what is measured.
  return (
    <Animated.View ref={place} onLayout={() => layouts.set(layouts.get() + 1)} style={style}>
      <Animated.View style={[styles.fill, pose]}>{children}</Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ fill: { flexGrow: 1 } });
