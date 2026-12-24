import { router, Stack } from 'expo-router';
import { useCallback, useState, type PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Headline } from '@/components/headline';
import { isIcon } from '@/components/icon';
import { NoHousehold } from '@/components/no-household';
import { BalanceBars } from '@/components/people';
import { ReportCard } from '@/components/report-card';
import { TripCard } from '@/components/trip-card';
import { Button, Card, Chip, Columns, Empty, ErrorText, IconTile, Loading, Row, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import { findCategory, groupsOf, insideOf, listCategories, type Category } from '@/lib/categories';
import { showDate, showMonth } from '@/lib/dates';
import { getMoney, listExpenses, pageSize, type ExpenseSummary, type Money } from '@/lib/expenses';
import { useHouseholdId } from '@/lib/household-id';
import type { Household } from '@/lib/households';
import { compare, formatMoney } from '@/lib/money';
import { useSession } from '@/lib/session';
import { isOver } from '@/lib/trips';

export default function HouseholdOverview() {
  const id = useHouseholdId();
  const { households, reloadHouseholds, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const wide = useWide();
  const [category, setCategory] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [money, categories, expenses] = await Promise.all([
      getMoney(id),
      listCategories(id),
      listExpenses(id, category),
      reloadHouseholds(),
    ]);
    return { money, categories, expenses, category };
  }, [id, category, reloadHouseholds]);
  const { data, error, reload } = useLoader(load);
  if (!household) return <NoHousehold reload={reload} />;

  const me = session?.user.id;
  const list =
    data && data.category === category ? (
      // A different first page (after adding or deleting) starts the list again.
      <Expenses
        key={data.expenses.map((e) => e.id).join()}
        household={household}
        money={data.money}
        categories={data.categories}
        category={category}
        first={data.expenses}
        me={me}
      />
    ) : error ? null : (
      <Loading />
    );

  return (
    <Screen
      onRefresh={reload}
      narrow={!wide}
      action={
        isOver(household) ? undefined : { label: 'Add expense', icon: 'add', onPress: () => router.push(`/household/${id}/add`) }
      }>
      <Stack.Screen options={{ title: household.name }} />
      <ErrorText>{error}</ErrorText>
      <Columns
        sideFirst
        main={
          <>
            {data && (data.expenses.length > 0 || category) ? (
              <Filter categories={data.categories} value={category} onChange={setCategory} />
            ) : null}
            {list}
          </>
        }
        side={
          <>
            <TripCard household={household} />
            {data ? <Balances household={household} money={data.money} me={me} /> : null}
            {wide ? <ReportCard about={{ kind: 'household', household: id }} /> : null}
          </>
        }
      />
      {wide ? null : <ReportCard about={{ kind: 'household', household: id }} />}
    </Screen>
  );
}

function Balances({ household, money, me }: { household: Household; money: Money; me?: string }) {
  const mine = money.people.find((p) => p.userId === me);
  const show = (amount: string) => formatMoney(amount.replace('-', ''), household.currency);
  const state = (amount: string) => compare(amount, '0');
  // People who left stay visible until they are settled.
  const shown = money.people.filter((p) => p === mine || p.active || state(p.balance) !== 0);
  const total = mine?.balance ?? '0';
  const settled = shown.every((p) => state(p.balance) === 0);

  return (
    <Card>
      <Headline
        label={state(total) === 0 ? 'Your balance' : state(total) > 0 ? 'You are owed' : 'You owe'}
        figure={state(total) === 0 ? 'Settled up' : show(total)}
        art={household.kind === 'trip' ? 'coin' : 'house'}
      />
      {settled ? null : (
        <>
          <BalanceBars
            money={money}
            people={shown.map((p) => ({
              id: p.id,
              label: p === mine ? 'You' : p.active ? p.name : `${p.name} (left)`,
              words:
                state(p.balance) === 0
                  ? 'settled up'
                  : state(p.balance) > 0
                    ? `${p === mine ? 'are' : 'is'} owed ${show(p.balance)}`
                    : `${p === mine ? 'owe' : 'owes'} ${show(p.balance)}`,
              balance: p.balance,
            }))}
          />
          <Button kind="secondary" label="Settle up" onPress={() => router.navigate(`/household/${household.id}/settle`)} />
        </>
      )}
    </Card>
  );
}

type FilterProps = { categories: Category[]; value: string | null; onChange: (category: string | null) => void };

function Filter({ categories, value, onChange }: FilterProps) {
  const group = findCategory(categories, value)?.group;
  const inside = group ? insideOf(categories, group.id) : [];
  return (
    <View role="group" aria-label="Show" style={styles.filter}>
      <Chips>
        <Chip plain label="All" accessibilityLabel="Show all" selected={!value} onPress={() => onChange(null)} />
        {groupsOf(categories).map((c) => (
          <Chip
            plain
            key={c.id}
            label={c.name}
            accessibilityLabel={`Show ${c.name}`}
            selected={group?.id === c.id}
            onPress={() => onChange(c.id)}
          />
        ))}
      </Chips>
      {inside.length > 0 ? (
        <Chips>
          {inside.map((c) => (
            <Chip
              plain
              key={c.id}
              label={c.name}
              accessibilityLabel={`Show only ${c.name}`}
              selected={value === c.id}
              onPress={() => onChange(value === c.id ? c.parent : c.id)}
            />
          ))}
        </Chips>
      ) : null}
    </View>
  );
}

/** One line to swipe along on a phone; wraps where there is room, since a mouse cannot swipe. */
function Chips({ children }: PropsWithChildren) {
  if (useWide()) return <View style={[styles.chips, styles.wrap]}>{children}</View>;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.edges}
      contentContainerStyle={[styles.chips, styles.inset]}>
      {children}
    </ScrollView>
  );
}

type ExpensesProps = {
  household: Household;
  money: Money;
  categories: Category[];
  category: string | null;
  first: ExpenseSummary[];
  me?: string;
};

function Expenses({ household, money, categories, category, first, me }: ExpensesProps) {
  const [more, setMore] = useState<ExpenseSummary[]>([]);
  const [done, setDone] = useState(first.length < pageSize);
  const { run, busy, error } = useAction();
  const expenses = [...first, ...more];
  const mine = money.people.find((p) => p.userId === me)?.id;
  const nameOf = (id: string) => (id === mine ? 'You' : (money.people.find((p) => p.id === id)?.name ?? 'Someone'));
  const show = (amount: string) => formatMoney(amount, household.currency);

  const loadMore = () =>
    run(async () => {
      const page = await listExpenses(household.id, category, expenses.length);
      setMore([...more, ...page.filter((e) => !expenses.some((x) => x.id === e.id))]);
      setDone(page.length < pageSize);
    });

  if (expenses.length === 0) {
    return category ? (
      <Empty art="pizza" title="Nothing in this category">
        Expenses show here once somebody picks this category for them.
      </Empty>
    ) : (
      <Empty art="pizza" title="No expenses yet">
        {isOver(household)
          ? 'Nothing was added while this trip was on.'
          : 'Add the first one by hand, or scan the bill and let the app fill in the items.'}
      </Empty>
    );
  }

  // Newest first already, so each month is one unbroken run.
  const months: { name: string; expenses: ExpenseSummary[] }[] = [];
  for (const e of expenses) {
    const name = showMonth(e.spent_on);
    if (months.at(-1)?.name !== name) months.push({ name, expenses: [] });
    months.at(-1)!.expenses.push(e);
  }

  return (
    <>
      {months.map((month) => (
        <Card key={month.name} title={month.name} list>
          {month.expenses.map((e) => {
            const icon = findCategory(categories, e.category)?.icon;
            return (
              <Row
                key={e.id}
                href={`/household/${household.id}/expense/${e.id}`}
                leading={<IconTile name={isIcon(icon) ? icon : e.category ? 'other' : 'expenses'} />}
                title={e.title}
                subtitle={`${showDate(e.spent_on, false)} · ${e.payers.map(nameOf).join(' and ')} paid${e.files > 0 ? ' · bill attached' : ''}`}
                value={show(e.total)}
                note={mine && e.shares[mine] ? `your share ${show(e.shares[mine])}` : 'not shared with you'}
              />
            );
          })}
        </Card>
      ))}
      <ErrorText>{error}</ErrorText>
      {done ? null : <Button kind="secondary" label="Show older expenses" onPress={loadMore} busy={busy} />}
    </>
  );
}

const styles = StyleSheet.create({
  filter: { gap: Spacing.two },
  chips: { flexDirection: 'row', gap: Spacing.two },
  wrap: { flexWrap: 'wrap' },
  // Runs to the edges of the screen, so a cut-off chip shows there is more.
  edges: { marginHorizontal: -Spacing.three },
  inset: { paddingHorizontal: Spacing.three },
});
