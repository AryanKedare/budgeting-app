import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, isIcon } from '@/components/icon';
import { BudgetMeter, CategoryBars, MonthColumns, SplitLegend } from '@/components/spending-charts';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Columns, Empty, ErrorText, IconTile, Line, Loading, Row, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLoader } from '@/hooks/use-loader';
import { useTheme } from '@/hooks/use-theme';
import { useWide } from '@/hooks/use-wide';
import { addMonths, isDate, localDate, showDate, showMonth } from '@/lib/dates';
import { compare, formatMoney, type Decimal } from '@/lib/money';
import { getMonth } from '@/lib/personal';
import { currenciesOf, lastMonths, reportFor, type Entry } from '@/lib/report';
import { useSession } from '@/lib/session';

/** How many expenses a phone shows before asking for the rest. */
const firstFew = 8;

export default function YourMoney() {
  const params = useLocalSearchParams<{ month?: string }>();
  const today = addMonths(localDate(), 0);
  const month = params.month && isDate(params.month) ? addMonths(params.month, 0) : today;
  const wide = useWide();
  const [chosen, setChosen] = useState<string | null>(null);

  // The chart stays put while you look around in it, and moves only for months outside it.
  const count = wide ? 12 : 6;
  const last = month <= today && month > addMonths(today, -count) ? today : month;
  const load = useCallback(async () => {
    const [report, latest] = await Promise.all([getMonth(month), last === month ? null : getMonth(last)]);
    return { month, report, trend: latest ?? report };
  }, [month, last]);
  const { data, error, reload } = useLoader(load);
  const open = (date: string) => router.setParams({ month: date });

  const heading = <MonthBar month={month} today={today} onChange={open} />;
  const action = { label: 'Add expense', icon: 'add', onPress: () => router.push('/money/add') } as const;
  if (!data || data.month !== month) {
    return (
      <Screen narrow={!wide} action={action} onRefresh={reload}>
        {heading}
        {error ? <ErrorText>{error}</ErrorText> : <Loading />}
      </Screen>
    );
  }

  const currencies = currenciesOf(data.report);
  const currency = chosen && currencies.includes(chosen) ? chosen : currencies[0];
  const show = (amount: Decimal) => formatMoney(amount, currency);
  const report = reportFor(data.report, currency);
  const months = lastMonths(data.trend, currency, last, count);
  const isOwn = currency === data.report.currency;
  const [whole, ...parts] = [report.budgets.find((b) => b.category === null), ...report.budgets.filter((b) => b.category !== null)];

  const summary = (
    <Card>
      <View>
        <ThemedText themeColor="textSecondary">{month > today ? 'You will have spent' : 'You spent'}</ThemedText>
        <ThemedText type="figure">{show(report.total)}</ThemedText>
      </View>
      <SplitLegend amounts={report} show={show} />
    </Card>
  );
  // A budget can only be changed from this month on, so earlier months just show the one they had.
  const canChange = isOwn && month >= today;
  const budgets = canChange || report.budgets.length > 0 ? (
    <Card title="Budget">
      {whole ? <BudgetMeter budget={whole} currency={currency} /> : null}
      {parts.map((b) => (b ? <BudgetMeter key={b.category} budget={b} currency={currency} /> : null))}
      {report.budgets.length === 0 ? (
        <ThemedText themeColor="textSecondary">
          Set how much you want to spend each month, on everything or on one category, and see here what is left.
        </ThemedText>
      ) : null}
      {canChange ? (
        <Button
          kind="secondary"
          label={report.budgets.length > 0 ? 'Change budgets' : 'Set a budget'}
          onPress={() => router.push('/money/budgets')}
        />
      ) : null}
    </Card>
  ) : null;
  const categories = report.categories.length > 0 ? (
    <Card title="Where it went">
      <CategoryBars categories={report.categories} currency={currency} />
    </Card>
  ) : null;
  const trend = months.some((m) => compare(m.total, '0') > 0) ? (
    <Card title="Month by month">
      <MonthColumns months={months} currency={currency} selected={month} onSelect={open} />
    </Card>
  ) : null;
  const paid = compare(report.paid.total, '0') > 0 || compare(report.paid.received, '0') > 0 ? (
    <Card title="What you paid">
      <ThemedText type="small" themeColor="textSecondary">
        Money that left your accounts: your own expenses, shared bills you paid for everybody, and what you paid back.
      </ThemedText>
      {report.paid.accounts.map((a) => (
        <Line key={a.name ?? ''} label={a.name ?? 'Account not noted'} value={show(a.amount)} />
      ))}
      <Line strong label="Paid in total" value={show(report.paid.total)} />
      {compare(report.paid.received, '0') > 0 ? <Line label="Paid back to you" value={show(report.paid.received)} /> : null}
    </Card>
  ) : null;
  // A new list for each month and currency, so "show all" starts again.
  const entries = <Entries key={`${month}${currency}`} entries={report.entries} month={month} currency={currency} all={wide} />;

  return (
    <Screen narrow={!wide} action={action} onRefresh={reload}>
      {heading}
      <ErrorText>{error}</ErrorText>
      {currencies.length > 1 ? (
        <View style={styles.currencies}>
          <View role="group" aria-label="Currency" style={styles.chips}>
            {currencies.map((c) => (
              <Chip plain key={c} label={c} accessibilityLabel={`Show ${c}`} selected={c === currency} onPress={() => setChosen(c)} />
            ))}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            Each currency has its own report, because exchange rates would make the amounts inexact.
          </ThemedText>
        </View>
      ) : null}
      {wide ? (
        <Columns
          main={
            <>
              {trend}
              {entries}
            </>
          }
          side={
            <>
              {summary}
              {budgets}
              {categories}
              {paid}
            </>
          }
        />
      ) : (
        <>
          {summary}
          {budgets}
          {categories}
          {entries}
          {trend}
          {paid}
        </>
      )}
    </Screen>
  );
}

function MonthBar({ month, today, onChange }: { month: string; today: string; onChange: (month: string) => void }) {
  const theme = useTheme();
  const arrow = (label: string, icon: 'earlier' | 'chevron', by: number, disabled = false) => (
    <Pressable
      role="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => onChange(addMonths(month, by))}
      style={[styles.arrow, { backgroundColor: theme.card, opacity: disabled ? 0.45 : 1 }]}>
      <Icon name={icon} color={theme.accent} />
    </Pressable>
  );
  return (
    <View style={styles.monthBar}>
      {arrow('Month before', 'earlier', -1)}
      <ThemedText type="subtitle" role="heading" aria-live="polite" style={styles.month}>
        {showMonth(month)}
      </ThemedText>
      {arrow('Month after', 'chevron', 1, month >= today)}
    </View>
  );
}

type EntriesProps = { entries: Entry[]; month: string; currency: string; all: boolean };

function Entries({ entries, month, currency, all }: EntriesProps) {
  const { households } = useSession();
  const [opened, setOpened] = useState(false);
  const show = (amount: Decimal) => formatMoney(amount, currency);
  if (entries.length === 0) {
    return (
      <Empty icon="money" title={`Nothing in ${showMonth(month)}`}>
        Expenses you add here are private. Your part of household and trip bills is included by itself.
      </Empty>
    );
  }
  const shown = all || opened ? entries : entries.slice(0, firstFew);
  return (
    <>
      <Card title="Everything this month" list>
        {shown.map((e) => {
          // Somebody who has moved out keeps their own past, but can no longer open the household.
          const isOpen = !e.household || households?.some((h) => h.id === e.household);
          const paid = compare(e.paid, '0') > 0;
          return (
            <Row
              key={e.id}
              href={isOpen ? (e.household ? `/household/${e.household}/expense/${e.id}` : `/money/expense/${e.id}`) : undefined}
              elsewhere={Boolean(e.household)}
              leading={<IconTile name={isIcon(e.icon) ? e.icon : e.category_name ? 'other' : 'expenses'} />}
              title={e.title}
              subtitle={`${showDate(e.spent_on, false)} · ${e.household_name ?? 'only yours'}${e.files > 0 ? ' · bill attached' : ''}`}
              value={show(e.share)}
              note={e.household ? (paid ? `you paid ${show(e.paid)}` : 'your part') : (e.account_name ?? undefined)}
            />
          );
        })}
      </Card>
      {shown.length < entries.length ? (
        <Button kind="secondary" label={`Show all ${entries.length}`} onPress={() => setOpened(true)} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // The arrows stay near the name of the month on big screens.
  monthBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, width: '100%', maxWidth: 488 },
  month: { flex: 1, textAlign: 'center' },
  arrow: { minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  currencies: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
