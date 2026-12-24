import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ExtraPersonColor, PeopleColors, textOn } from '@/constants/palette';
import { Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import type { Money, Share } from '@/lib/expenses';
import { compare, type Decimal } from '@/lib/money';

/** Each person keeps one colour everywhere, set by when they joined. */
function usePersonColor(money: Money) {
  const mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  return (person: string) => PeopleColors[mode][money.seats.indexOf(person)] ?? ExtraPersonColor[mode];
}

export function Avatar({ money, person }: { money: Money; person: string }) {
  const color = usePersonColor(money)(person);
  const name = money.people.find((p) => p.id === person)?.name ?? '?';
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={[styles.avatar, { backgroundColor: color }]}>
      <ThemedText type="smallBold" maxFontSizeMultiplier={1.3} style={{ color: textOn(color) }}>
        {[...name.trim()][0]?.toUpperCase()}
      </ThemedText>
    </View>
  );
}

type BalanceBarsProps = {
  money: Money;
  people: { id: string; label: string; words: string; balance: Decimal }[];
};

/**
 * Who is ahead and who is behind, on one line down the middle: bars to the right get money
 * back, bars to the left owe it. The exact amount is always written beside the bar.
 */
export function BalanceBars({ money, people }: BalanceBarsProps) {
  const theme = useTheme();
  // Only the length of a bar uses an approximate number; amounts stay exact text.
  const largest = Math.max(...people.map((p) => Math.abs(Number(p.balance))));
  return (
    <View style={styles.people}>
      {people.map((p) => {
        const side = compare(p.balance, '0');
        const width = `${side === 0 ? 0 : Math.max(2, (Math.abs(Number(p.balance)) / largest) * 100)}%` as const;
        return (
          <View key={p.id} style={styles.person}>
            <Avatar money={money} person={p.id} />
            <View style={styles.grow}>
              <View style={styles.words}>
                <ThemedText style={styles.shrink}>{p.label}</ThemedText>
                <ThemedText type="strong" style={styles.figures}>
                  {p.words}
                </ThemedText>
              </View>
              <View aria-hidden style={styles.beam}>
                <View style={[styles.half, styles.left]}>
                  {side < 0 ? <View style={[styles.bar, styles.barLeft, { width, backgroundColor: theme.behind }]} /> : null}
                </View>
                <View style={[styles.middle, { backgroundColor: theme.textSecondary }]} />
                <View style={styles.half}>
                  {side > 0 ? <View style={[styles.bar, styles.barRight, { width, backgroundColor: theme.ahead }]} /> : null}
                </View>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

type ShareListProps = { money: Money; shares: Share[]; nameOf: (person: string) => string; show: (amount: Decimal) => string };

/** One bill cut into each person's part, with the exact amounts underneath. */
export function ShareList({ money, shares, nameOf, show }: ShareListProps) {
  const colorOf = usePersonColor(money);
  // Everybody in the order they joined, so a person is in the same place on every bill.
  const inOrder = [...shares].sort((a, b) => money.seats.indexOf(a.person) - money.seats.indexOf(b.person));
  const parts = inOrder.filter((s) => compare(s.amount, '0') > 0);
  return (
    <View style={styles.people}>
      {parts.length > 1 ? (
        <View aria-hidden style={styles.cut}>
          {parts.map((s) => (
            <View key={s.person} style={{ flex: Number(s.amount), minWidth: 4, backgroundColor: colorOf(s.person) }} />
          ))}
        </View>
      ) : null}
      {inOrder.map((s) => (
        <View key={s.person} style={styles.person}>
          <Avatar money={money} person={s.person} />
          <ThemedText style={styles.grow}>{nameOf(s.person)}</ThemedText>
          <ThemedText type="strong" style={styles.figures}>
            {show(s.amount)}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  people: { gap: 14 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1, gap: 6 },
  shrink: { flexShrink: 1 },
  words: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: Spacing.two },
  figures: { fontVariant: ['tabular-nums'] },
  beam: { flexDirection: 'row', alignItems: 'center', height: 14 },
  half: { flex: 1, flexDirection: 'row' },
  left: { justifyContent: 'flex-end' },
  middle: { width: 1.5, height: 14 },
  bar: { height: 8 },
  barLeft: { borderTopLeftRadius: 4, borderBottomLeftRadius: 4 },
  barRight: { borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  cut: { flexDirection: 'row', gap: 2, height: 14, borderRadius: 7, overflow: 'hidden' },
});
