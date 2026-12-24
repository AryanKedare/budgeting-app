import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EntryRow, MoveRow } from '@/components/entry-row';
import { Headline } from '@/components/headline';
import { Icon } from '@/components/icon';
import { MoneyFlow, PlanMeters } from '@/components/money-flow';
import { RecurringRow } from '@/components/recurring-row';
import { ReportCard } from '@/components/report-card';
import { BudgetMeter, CategoryBars, MonthColumns, SplitLegend } from '@/components/spending-charts';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, Columns, Empty, ErrorText, IconTile, Line, Loading, Row, Screen } from '@/components/ui';
import { look, Radius, Spacing } from '@/constants/theme';
import { useLoader } from '@/hooks/use-loader';
import { useTheme } from '@/hooks/use-theme';
import { useSidebar, useWide } from '@/hooks/use-wide';
import { addMonths, isDate, localDate, showMonth } from '@/lib/dates';
import { compare, formatMoney, type Decimal } from '@/lib/money';
import { getMonth, listOwnCategories, listOwnRecurring } from '@/lib/personal';
import { currenciesOf, flowOf, lastMonths, reportFor, type Entry } from '@/lib/report';

/** How many expenses a phone shows before asking for the rest. */
const firstFew = 8;
/** How many recurring payments to show here. The rest is a tap away. */
const nextFew = 3;

/** The month, with what repeats once the database knows about that. */
async function loadMonth(month: string) {
  const report = await getMonth(month);
  const [recurring, categories] = report.parts ? await Promise.all([listOwnRecurring(), listOwnCategories()]) : [[], []];
  return { report, recurring, categories };
}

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
    const [shown, latest] = await Promise.all([loadMonth(month), last === month ? null : getMonth(last)]);
    return { month, ...shown, trend: latest ?? shown.report };
  }, [month, last]);
  const { data, error, reload } = useLoader(load);
  const open = (date: string) => router.setParams({ month: date });

  const heading = <MonthBar month={month} today={today} onChange={open} />;
  const action = { label: 'Add', icon: 'add', onPress: () => router.push('/money/add') } as const;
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
  const [whole, ...byCategory] = [report.budgets.find((b) => b.category === null), ...report.budgets.filter((b) => b.category !== null)];

  const flow = flowOf(data.report, currency);
  const { parts } = data.report;
  const canPlan = isOwn && month >= today;
  const hasFlow = flow.moves.length > 0;
  const summary = hasFlow ? (
    <Card>
      <Headline label="You received" figure={show(flow.received)} art="piggy" />
      <MoneyFlow flow={flow} currency={currency} />
      {compare(flow.received, '0') === 0 && canPlan ? (
        <Button kind="secondary" icon="income" label="Add your income" onPress={() => router.push('/money/add?what=income')} />
      ) : null}
    </Card>
  ) : (
    <Card>
      <Headline label={month > today ? 'You will have spent' : 'You spent'} figure={show(report.total)} art="coin" />
      <SplitLegend amounts={report} show={show} />
      {parts && canPlan ? (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            Add your salary to see what part goes to spending, savings, mortgage and investments.
          </ThemedText>
          <Button kind="secondary" icon="income" label="Add your income" onPress={() => router.push('/money/add?what=income&repeats=1')} />
        </>
      ) : null}
    </Card>
  );
  // A budget can only be changed from this month on, so earlier months just show the one they had.
  const hasBudget = report.budgets.length > 0 || flow.expected !== null || flow.parts.some((p) => p.planned);
  const budgets = canPlan || hasBudget ? (
    <Card title="Budget">
      <PlanMeters flow={flow} currency={currency} />
      {whole ? <BudgetMeter budget={whole} currency={currency} /> : null}
      {byCategory.map((b) => (b ? <BudgetMeter key={b.category} budget={b} currency={currency} /> : null))}
      {hasBudget ? null : (
        <ThemedText themeColor="textSecondary">
          {parts
            ? 'Decide what part of your money goes to spending, savings, mortgage, investments or something of your own, and see here how it is going.'
            : 'Set how much you want to spend each month, on everything or on one category, and see here what is left.'}
        </ThemedText>
      )}
      {canPlan ? (
        <Button
          kind="secondary"
          label={hasBudget ? 'Change budget' : 'Set a budget'}
          onPress={() => router.push('/money/budgets')}
        />
      ) : null}
    </Card>
  ) : null;
  const recurring = parts && month >= today ? (
    <Card title="Recurring" list>
      {data.recurring.slice(0, nextFew).map((item) => (
        <RecurringRow key={item.id} item={item} categories={data.categories} parts={parts} />
      ))}
      {data.recurring.length > 0 ? (
        <Row
          title={data.recurring.length > nextFew ? `See all ${data.recurring.length}` : 'See and add more'}
          href="/money/recurring"
        />
      ) : (
        <Row
          leading={<IconTile name="bills" />}
          title="Add what repeats"
          subtitle="Salary, insurance, mobile bill: each adds itself when it is due"
          href="/money/recurring"
        />
      )}
    </Card>
  ) : null;
  const categories = report.categories.length > 0 ? (
    <Card title="What you spent it on">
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
        {`Money that left your accounts: your own expenses, shared bills you paid for everybody, ${hasFlow ? 'what you paid back, and what went to savings and other parts.' : 'and what you paid back.'}`}
      </ThemedText>
      {report.paid.accounts.map((a) => (
        <Line key={a.name ?? ''} label={a.name ?? 'Account not noted'} value={show(a.amount)} />
      ))}
      <Line strong label="Paid in total" value={show(report.paid.total)} />
      {compare(report.paid.received, '0') > 0 ? <Line label="Paid back to you" value={show(report.paid.received)} /> : null}
    </Card>
  ) : null;
  // Another month starts without the last one's "Sent".
  const overview = month <= today ? <ReportCard key={month} about={{ kind: 'own' }} month={month} /> : null;
  // A new list for each month and currency, so "show all" starts again.
  const entries = (
    <Entries key={`${month}${currency}`} entries={report.entries} automatic={data.report.automatic} month={month} all={wide} />
  );
  const moves = hasFlow ? (
    <Card title="Income and savings" list>
      {flow.moves.map((m) => (
        <MoveRow key={m.id} move={m} parts={parts ?? []} />
      ))}
    </Card>
  ) : null;

  const pick = currencies.length > 1 ? (
    <View role="group" aria-label="Currency" style={styles.chips}>
      {currencies.map((c) => (
        <Chip plain key={c} label={c} accessibilityLabel={`Show ${c}`} selected={c === currency} onPress={() => setChosen(c)} />
      ))}
    </View>
  ) : null;

  return (
    <Screen narrow={!wide} action={action} onRefresh={reload}>
      <View style={styles.tools}>
        <View style={wide && styles.toolRow}>
          {heading}
          {wide ? pick : null}
        </View>
        {wide ? null : pick}
        {pick ? (
          <ThemedText type="small" themeColor="textSecondary">
            Each currency has its own report, because exchange rates would make the amounts inexact.
          </ThemedText>
        ) : null}
      </View>
      <ErrorText>{error}</ErrorText>
      {wide ? (
        <Columns
          main={
            <>
              {trend}
              {moves}
              {entries}
            </>
          }
          side={
            <>
              {summary}
              {budgets}
              {overview}
              {recurring}
              {categories}
              {paid}
            </>
          }
        />
      ) : (
        <>
          {summary}
          {budgets}
          {overview}
          {recurring}
          {categories}
          {moves}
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
  const sidebar = useSidebar();
  const arrow = (label: string, icon: 'earlier' | 'chevron', by: number, disabled = false) => (
    <Pressable
      role="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => onChange(addMonths(month, by))}
      style={[styles.arrow, { backgroundColor: theme.card, borderColor: theme.border, opacity: disabled ? 0.45 : 1 }]}>
      <Icon name={icon} color={theme.accent} />
    </Pressable>
  );
  if (sidebar) {
    return (
      <View style={styles.monthTools}>
        {arrow('Month before', 'earlier', -1)}
        {arrow('Month after', 'chevron', 1, month >= today)}
        <ThemedText type="subtitle" role="heading" aria-live="polite" style={styles.monthName}>
          {showMonth(month)}
        </ThemedText>
      </View>
    );
  }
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

type EntriesProps = { entries: Entry[]; /** The ones that added themselves. */ automatic?: string[]; month: string; all: boolean };

function Entries({ entries, automatic, month, all }: EntriesProps) {
  const [opened, setOpened] = useState(false);
  if (entries.length === 0) {
    return (
      <Empty art="coin" title={`Nothing in ${showMonth(month)}`}>
        Expenses you add here are private. Your part of household and trip bills is included by itself.
      </Empty>
    );
  }
  const shown = all || opened ? entries : entries.slice(0, firstFew);
  return (
    <>
      <Card title="Everything you spent on" list>
        {shown.map((e) => (
          <EntryRow key={e.id} entry={e} automatic={automatic?.includes(e.id)} />
        ))}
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
  monthTools: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  monthName: { marginLeft: Spacing.two },
  arrow: { minWidth: 44, minHeight: 44, borderRadius: Radius.button, borderWidth: look === 'web' ? 1 : 0, alignItems: 'center', justifyContent: 'center' },
  tools: { gap: 12 },
  toolRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
