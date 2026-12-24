import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { isIcon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { IconTile } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { showMonth, showMonthShort } from '@/lib/dates';
import { compare, formatMoney, type Decimal } from '@/lib/money';
import { ticksFor, type Budget, type CategoryTotal, type Split } from '@/lib/report';

// Bars are drawn from approximate numbers. Every amount beside them is exact text.
const names = { own: 'Only yours', shared: 'Your part of shared bills' };
const some = (amount: Decimal) => compare(amount, '0') > 0;

function Swatch({ color }: { color: string }) {
  return <View aria-hidden style={[styles.swatch, { backgroundColor: color }]} />;
}

/** Which colour is which, with the amounts when they are given. */
export function SplitLegend({ amounts, show }: { amounts?: Split; show?: (amount: Decimal) => string }) {
  const theme = useTheme();
  return (
    <View style={amounts ? styles.legendLines : styles.legend}>
      {(['own', 'shared'] as const).map((part) => (
        <View key={part} style={styles.legendItem}>
          <Swatch color={theme[part]} />
          <ThemedText type={amounts ? 'default' : 'small'} themeColor={amounts ? 'text' : 'textSecondary'} style={amounts && styles.grow}>
            {names[part]}
          </ThemedText>
          {amounts && show ? (
            <ThemedText type="strong" style={styles.figures}>
              {show(part === 'own' ? amounts.personal : amounts.household)}
            </ThemedText>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** One bar cut into what you spent alone and your part of shared bills. */
function SplitBar({ amounts, largest }: { amounts: Split; largest: number }) {
  const theme = useTheme();
  const width = `${Math.max(1.5, (Number(amounts.total) / largest) * 100)}%` as const;
  return (
    <View aria-hidden style={[styles.bar, { width }]}>
      {some(amounts.personal) ? <View style={{ flex: Number(amounts.personal), minWidth: 2, backgroundColor: theme.own }} /> : null}
      {some(amounts.household) ? <View style={{ flex: Number(amounts.household), minWidth: 2, backgroundColor: theme.shared }} /> : null}
    </View>
  );
}

/** Where the money went, largest first. */
export function CategoryBars({ categories, currency }: { categories: CategoryTotal[]; currency: string }) {
  const show = (amount: Decimal) => formatMoney(amount, currency);
  const largest = Number(categories[0]?.total ?? 0);
  return (
    <View style={styles.rows}>
      {categories.map((c) => (
        <View key={c.key} style={styles.category}>
          <IconTile name={isIcon(c.icon) ? c.icon : 'other'} />
          <View style={styles.categoryText}>
            <View style={styles.words}>
              <ThemedText style={styles.shrink}>{c.name}</ThemedText>
              <ThemedText type="strong" style={styles.figures}>
                {show(c.total)}
              </ThemedText>
            </View>
            <SplitBar amounts={c} largest={largest} />
            {some(c.personal) && some(c.household) ? (
              <ThemedText type="small" themeColor="textSecondary">
                {`${show(c.personal)} only yours · ${show(c.household)} shared`}
              </ThemedText>
            ) : null}
          </View>
        </View>
      ))}
      <SplitLegend />
    </View>
  );
}

/** How much of a budget is used. Going over is said in words, not only shown in red. */
export function BudgetMeter({ budget, currency }: { budget: Budget & { spent: Decimal; left: Decimal }; currency: string }) {
  const show = (amount: Decimal) => formatMoney(amount.replace('-', ''), currency);
  const over = compare(budget.left, '0') < 0;
  return (
    <Meter
      label={budget.name ?? 'All spending'}
      value={over ? `${show(budget.left)} over` : `${show(budget.left)} left`}
      note={`${show(budget.spent)} of ${show(budget.amount)}`}
      part={Number(budget.spent) / Number(budget.amount)}
      over={over}
    />
  );
}

type MeterProps = { label: string; value: string; note: string; /** How full it is, from 0 to 1. */ part: number; over: boolean };

/** How much of something is used up. The words say it too, so the bar is only drawn. */
export function Meter({ label, value, note, part, over }: MeterProps) {
  const theme = useTheme();
  return (
    <View style={styles.meter}>
      <View style={styles.words}>
        <ThemedText style={styles.shrink}>{label}</ThemedText>
        <ThemedText type="strong" themeColor={over ? 'danger' : 'text'} style={styles.figures}>
          {value}
        </ThemedText>
      </View>
      <View aria-hidden style={[styles.track, { backgroundColor: over ? theme.dangerSoft : theme.soft }]}>
        {part > 0 ? (
          <View
            style={[styles.fill, { width: `${Math.min(100, Math.max(2, part * 100))}%`, backgroundColor: over ? theme.danger : theme.onSoft }]}
          />
        ) : null}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {note}
      </ThemedText>
    </View>
  );
}

type MonthColumnsProps = {
  months: (Split & { month: string })[];
  currency: string;
  /** The month the page is about. */
  selected: string;
  onSelect: (month: string) => void;
};

/** Month by month. Pointing at a month shows its amounts; choosing it opens it. */
export function MonthColumns({ months, currency, selected, onSelect }: MonthColumnsProps) {
  const theme = useTheme();
  const [pointed, setPointed] = useState<string | null>(null);
  const show = (amount: Decimal) => formatMoney(amount, currency);
  const shown = months.find((m) => m.month === pointed) ?? months.find((m) => m.month === selected) ?? months[months.length - 1];
  const ticks = ticksFor(Math.max(...months.map((m) => Number(m.total))));
  const top = ticks[ticks.length - 1];
  const height = (amount: Decimal | number) => `${(Number(amount) / top) * 100}%` as const;

  return (
    <View style={styles.trend}>
      <View>
        <View style={styles.words}>
          <ThemedText type="strong">{showMonth(shown.month)}</ThemedText>
          <ThemedText type="strong" style={styles.figures}>
            {show(shown.total)}
          </ThemedText>
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {`${show(shown.personal)} only yours · ${show(shown.household)} shared`}
        </ThemedText>
      </View>
      <View style={styles.plotRow}>
        <View aria-hidden style={styles.scale}>
          {ticks.map((tick) => (
            // Only the widest label takes up space, so the scale is exactly as wide as it needs to be.
            <ThemedText key={tick} type="small" themeColor="textSecondary" maxFontSizeMultiplier={1.2} style={[styles.tick, { bottom: height(tick) }]}>
              {show(String(tick)).replace(/\.0+$/, '')}
            </ThemedText>
          ))}
          <ThemedText type="small" maxFontSizeMultiplier={1.2} style={styles.spacer}>
            {show(String(top)).replace(/\.0+$/, '')}
          </ThemedText>
        </View>
        <View style={styles.plotArea}>
          <View style={styles.plot}>
            {ticks.map((tick) => (
              <View key={tick} aria-hidden style={[styles.gridline, { bottom: height(tick), backgroundColor: theme.border }]} />
            ))}
            {months.map((m) => (
              <Pressable
                key={m.month}
                role="button"
                accessibilityLabel={`${showMonth(m.month)}: ${show(m.total)}, of which ${show(m.personal)} only yours and ${show(m.household)} shared`}
                accessibilityState={{ selected: m.month === selected }}
                aria-pressed={m.month === selected}
                onPress={() => onSelect(m.month)}
                onHoverIn={() => setPointed(m.month)}
                onHoverOut={() => setPointed((now) => (now === m.month ? null : now))}
                onFocus={() => setPointed(m.month)}
                onBlur={() => setPointed(null)}
                style={[styles.slot, m.month === shown.month && { backgroundColor: theme.field }]}>
                {some(m.household) ? <View style={[styles.column, styles.end, { height: height(m.household), backgroundColor: theme.shared }]} /> : null}
                {some(m.household) && some(m.personal) ? <View style={styles.gap} /> : null}
                {some(m.personal) ? (
                  <View style={[styles.column, !some(m.household) && styles.end, { height: height(m.personal), backgroundColor: theme.own }]} />
                ) : null}
              </Pressable>
            ))}
          </View>
          <View aria-hidden style={styles.labels}>
            {months.map((m) => (
              <ThemedText
                key={m.month}
                type={m.month === selected ? 'smallBold' : 'small'}
                themeColor={m.month === selected ? 'text' : 'textSecondary'}
                maxFontSizeMultiplier={1.2}
                numberOfLines={1}
                style={styles.label}>
                {showMonthShort(m.month)}
              </ThemedText>
            ))}
          </View>
        </View>
      </View>
      <SplitLegend />
    </View>
  );
}

const styles = StyleSheet.create({
  swatch: { width: 12, height: 12, borderRadius: 4 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.three, rowGap: Spacing.one },
  legendLines: { gap: Spacing.two },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  grow: { flex: 1 },
  shrink: { flexShrink: 1 },
  figures: { fontVariant: ['tabular-nums'] },
  words: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: Spacing.two },
  bar: { flexDirection: 'row', gap: 2, height: 8, borderTopRightRadius: 4, borderBottomRightRadius: 4, overflow: 'hidden' },
  rows: { gap: 18 },
  category: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  categoryText: { flex: 1, gap: 6 },
  meter: { gap: 6 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  trend: { gap: Spacing.three },
  plotRow: { flexDirection: 'row', gap: Spacing.two, paddingTop: Spacing.two },
  scale: { height: 180 },
  tick: { position: 'absolute', right: 0, marginBottom: -10 },
  spacer: { opacity: 0 },
  plotArea: { flex: 1, gap: 6 },
  plot: { height: 180, flexDirection: 'row' },
  gridline: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', borderRadius: 8, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  column: { width: '60%', maxWidth: 24 },
  end: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  gap: { height: 2 },
  labels: { flexDirection: 'row' },
  label: { flex: 1, textAlign: 'center' },
});
