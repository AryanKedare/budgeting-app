import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ExtraPersonColor, PartColors } from '@/constants/palette';
import { Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { add, compare, formatMoney, subtract, type Decimal } from '@/lib/money';
import { percentOf, type flowOf, type PartTotal } from '@/lib/report';

// Bars are drawn from approximate numbers. Every amount beside them is exact text.
const some = (amount: Decimal) => compare(amount, '0') > 0;
const plain = (amount: Decimal) => amount.replace('-', '');

/** A part's colour, by its place in the list of all parts, so it is the same in every month. */
export function usePartColor() {
  const mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  return (place: number): string => PartColors[mode][place] ?? ExtraPersonColor[mode];
}

export type Slice = { key: string; name: string; color: string; amount: Decimal; note?: string };

/** One bar for the whole income, cut into where it goes, with what is left over in grey. */
export function FlowBar({ slices, whole }: { slices: Slice[]; whole: Decimal }) {
  const theme = useTheme();
  const shown = slices.filter((s) => some(s.amount));
  const left = subtract(whole, add('0', ...shown.map((s) => s.amount)));
  return (
    <View aria-hidden style={styles.bar}>
      {shown.map((s) => (
        <View key={s.key} style={{ flex: Number(s.amount), minWidth: 3, backgroundColor: s.color }} />
      ))}
      {some(left) || shown.length === 0 ? <View style={{ flex: Number(left) || 1, minWidth: 3, backgroundColor: theme.border }} /> : null}
    </View>
  );
}

type LineProps = { name: string; amount: string; color?: string; percent?: string | null; danger?: boolean };

/** A part of the bar in words: its colour, its exact amount, and its share of the income. */
export function FlowLine({ name, amount, color, percent, danger }: LineProps) {
  return (
    <View style={styles.line}>
      <View aria-hidden style={[styles.swatch, color ? { backgroundColor: color } : null]} />
      <ThemedText style={styles.name} type={color ? 'default' : 'strong'} themeColor={danger ? 'danger' : 'text'}>
        {name}
      </ThemedText>
      {percent ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.figures}>
          {percent}
        </ThemedText>
      ) : null}
      <ThemedText type="strong" themeColor={danger ? 'danger' : 'text'} style={[styles.figures, styles.amount]}>
        {amount}
      </ThemedText>
    </View>
  );
}

/** Where the month's income went: spent, put in parts, or left over. */
export function MoneyFlow({ flow, currency }: { flow: ReturnType<typeof flowOf>; currency: string }) {
  const theme = useTheme();
  const partColor = usePartColor();
  const show = (amount: Decimal) => formatMoney(amount, currency);
  const over = compare(flow.left, '0') < 0;
  const percent = (amount: Decimal) => percentOf(amount, flow.received);
  const slices: Slice[] = [
    { key: 'own', name: 'Spent, only yours', color: theme.own, amount: flow.spending.personal },
    { key: 'shared', name: 'Your part of shared bills', color: theme.shared, amount: flow.spending.household },
    ...flow.parts.map((p) => ({ key: p.id, name: p.name, color: partColor(p.place), amount: p.amount })),
  ].filter((s) => some(s.amount));
  return (
    <View style={styles.flow}>
      <FlowBar slices={slices} whole={over ? add(flow.spent, flow.aside) : flow.received} />
      <View style={styles.lines}>
        {slices.map((s) => (
          <FlowLine key={s.key} name={s.name} color={s.color} percent={percent(s.amount)} amount={show(s.amount)} />
        ))}
        {some(flow.received) ? (
          <FlowLine
            name={over ? 'More out than in' : 'Left over'}
            danger={over}
            percent={over ? null : percent(flow.left)}
            amount={show(plain(flow.left))}
          />
        ) : null}
      </View>
      {some(flow.received) && slices.length > 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Percentages are parts of what you received.
        </ThemedText>
      ) : null}
    </View>
  );
}

type GoalProps = { name: string; amount: Decimal; planned: Decimal; currency: string; color: string; toGo?: string };

/** How far a plan is. Reaching it is good, and so is going past it, so nothing here turns red. */
export function GoalMeter({ name, amount, planned, currency, color, toGo = 'to go' }: GoalProps) {
  const theme = useTheme();
  const show = (value: Decimal) => formatMoney(plain(value), currency);
  const side = compare(amount, planned);
  const rest = subtract(planned, amount);
  return (
    <View style={styles.meter}>
      <View style={styles.words}>
        <ThemedText style={styles.shrink}>{name}</ThemedText>
        <ThemedText type="strong" style={styles.figures}>
          {side === 0 ? 'As planned' : side < 0 ? `${show(rest)} ${toGo}` : `${show(rest)} more than planned`}
        </ThemedText>
      </View>
      <View aria-hidden style={[styles.track, { backgroundColor: theme.soft }]}>
        {some(amount) ? (
          <View style={[styles.fill, { width: `${Math.min(100, Math.max(2, (Number(amount) / Number(planned)) * 100))}%`, backgroundColor: color }]} />
        ) : null}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {`${show(amount)} of ${show(planned)}`}
      </ThemedText>
    </View>
  );
}

/** Income first, then every part that has a plan. */
export function PlanMeters({ flow, currency }: { flow: { received: Decimal; expected: Decimal | null; parts: PartTotal[] }; currency: string }) {
  const theme = useTheme();
  const partColor = usePartColor();
  return (
    <>
      {flow.expected ? (
        <GoalMeter name="Income" amount={flow.received} planned={flow.expected} currency={currency} color={theme.onSoft} toGo="to come" />
      ) : null}
      {flow.parts.map((p) =>
        p.planned ? (
          <GoalMeter key={p.id} name={p.name} amount={p.amount} planned={p.planned} currency={currency} color={partColor(p.place)} />
        ) : null,
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flow: { gap: Spacing.three },
  bar: { flexDirection: 'row', gap: 2, height: 16, borderRadius: 6, overflow: 'hidden' },
  lines: { gap: 10 },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  swatch: { width: 12, height: 12, borderRadius: 4 },
  name: { flex: 1, minWidth: 0 },
  // Room for five figures, so that the percentages before it line up.
  amount: { minWidth: 100, textAlign: 'right' },
  figures: { fontVariant: ['tabular-nums'] },
  meter: { gap: 6 },
  words: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: Spacing.two },
  shrink: { flexShrink: 1 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
