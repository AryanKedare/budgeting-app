import { Platform, StyleSheet, View } from 'react-native';

import { Art, type ArtName } from '@/components/household-art';
import { Moving } from '@/components/scroll-motion';
import { ThemedText } from '@/components/themed-text';
import type { ThemeColor } from '@/constants/theme';

type HeadlineProps = { label: string; figure: string; art: ArtName; color?: ThemeColor; quiet?: ThemeColor };

/** The one number a page is about, large, with a drawing that turns a little as the page scrolls. */
export function Headline({ label, figure, art, color = 'text', quiet = 'textSecondary' }: HeadlineProps) {
  return (
    <View style={styles.row}>
      <View style={styles.words}>
        <ThemedText themeColor={quiet}>{label}</ThemedText>
        <ThemedText type="figure" themeColor={color} {...shrinking}>
          {figure}
        </ThemedText>
      </View>
      <Moving from={{ turn: 14 }} to={{ turn: -14 }} until={1.1}>
        <Art name={art} size={76} />
      </Moving>
    </View>
  );
}

/** Phones make a long amount smaller. Browsers cannot, and would cut it off instead. */
const shrinking = Platform.OS === 'web' ? null : { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 };

/** A sentence with a drawing, for the part of a page that has nothing in it, or nothing left to do. */
export function ArtNote({ art, children }: { art: ArtName; children: string }) {
  return (
    <View style={styles.row}>
      <Art name={art} size={56} />
      <ThemedText themeColor="textSecondary" style={styles.words}>
        {children}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  words: { flex: 1, minWidth: 0 },
});
