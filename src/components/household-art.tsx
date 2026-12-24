import { Image } from 'expo-image';

/** Things found at home, drawn for this app: bright, with a side in the shade, and some of them with a face. */
const drawings = {
  bulb: require('@/assets/art/bulb.svg'),
  coin: require('@/assets/art/coin.svg'),
  house: require('@/assets/art/house.svg'),
  key: require('@/assets/art/key.svg'),
  loaf: require('@/assets/art/loaf.svg'),
  milk: require('@/assets/art/milk.svg'),
  piggy: require('@/assets/art/piggy.svg'),
  pizza: require('@/assets/art/pizza.svg'),
  suitcase: require('@/assets/art/suitcase.svg'),
};

export type ArtName = keyof typeof drawings;

/** One of the drawings. Decoration beside words: screen readers skip it. */
export function Art({ name, size }: { name: ArtName; size: number }) {
  return (
    <Image
      source={drawings[name]}
      style={{ width: size, height: size, flexShrink: 0 }}
      contentFit="contain"
      accessible={false}
      aria-hidden
      importantForAccessibility="no"
    />
  );
}
