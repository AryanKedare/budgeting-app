import { Link, router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Line, Loading, Screen } from '@/components/ui';
import { Spacing, WideLayoutWidth } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { showDate } from '@/lib/dates';
import { getMoney, listExpenses, pageSize, type ExpenseSummary, type Money } from '@/lib/expenses';
import type { Household } from '@/lib/households';
import { compare, formatMoney } from '@/lib/money';
import { useSession } from '@/lib/session';

export default function HouseholdOverview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { households, householdsError, reloadHouseholds, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const wide = useWindowDimensions().width >= WideLayoutWidth;

  const load = useCallback(async () => {
    const [money, expenses] = await Promise.all([getMoney(id), listExpenses(id), reloadHouseholds()]);
    return { money, expenses };
  }, [id, reloadHouseholds]);
  const { data, error, reload } = useLoader(load);

  if (!households) return <Screen>{householdsError ? <ErrorText>{householdsError}</ErrorText> : <Loading />}</Screen>;
  if (!household) {
    return (
      <Screen onRefresh={reload}>
        <Stack.Screen options={{ title: 'Household' }} />
        <ThemedText>This household does not exist, or you are no longer in it.</ThemedText>
        <Button label="See your households" onPress={() => router.dismissTo('/')} />
      </Screen>
    );
  }

  const me = session?.user.id;
  const actions = (
    <View style={styles.stack}>
      <Button label="Add expense" onPress={() => router.push(`/household/${id}/add`)} />
      {data ? <Balances household={household} money={data.money} me={me} /> : null}
      <Button kind="secondary" label="People and settings" onPress={() => router.push(`/household/${id}/settings`)} />
    </View>
  );
  // A different first page (after adding or deleting) starts the list again.
  const list = data ? (
    <Expenses
      key={data.expenses.map((e) => e.id).join()}
      household={household}
      money={data.money}
      first={data.expenses}
      me={me}
    />
  ) : error ? null : (
    <Loading />
  );

  return (
    <Screen onRefresh={reload} narrow={!wide}>
      <Stack.Screen options={{ title: household.name }} />
      <ErrorText>{error}</ErrorText>
      {wide ? (
        <View style={styles.columns}>
          <View style={styles.main}>{list}</View>
          <View style={styles.side}>{actions}</View>
        </View>
      ) : (
        <>
          {actions}
          {list}
        </>
      )}
    </Screen>
  );
}

function Balances({ household, money, me }: { household: Household; money: Money; me?: string }) {
  const mine = money.people.find((p) => p.userId === me);
  const show = (amount: string) => formatMoney(amount.replace('-', ''), household.currency);
  const state = (amount: string) => compare(amount, '0');
  // People who left stay visible until they are settled.
  const others = money.people.filter((p) => p !== mine && (p.active || state(p.balance) !== 0));
  const total = mine?.balance ?? '0';

  return (
    <Card title="Balances">
      <ThemedText style={styles.total}>
        {state(total) === 0 ? 'You are settled up' : `You ${state(total) > 0 ? 'are owed' : 'owe'} ${show(total)}`}
      </ThemedText>
      {others.map((p) => (
        <Line
          key={p.id}
          label={p.active ? p.name : `${p.name} (left)`}
          value={state(p.balance) === 0 ? 'settled up' : `${state(p.balance) > 0 ? 'is owed' : 'owes'} ${show(p.balance)}`}
        />
      ))}
      <Button kind="secondary" label="Settle up" onPress={() => router.push(`/household/${household.id}/settle`)} />
    </Card>
  );
}

type ExpensesProps = { household: Household; money: Money; first: ExpenseSummary[]; me?: string };

function Expenses({ household, money, first, me }: ExpensesProps) {
  const [more, setMore] = useState<ExpenseSummary[]>([]);
  const [done, setDone] = useState(first.length < pageSize);
  const { run, busy, error } = useAction();
  const expenses = [...first, ...more];
  const mine = money.people.find((p) => p.userId === me)?.id;
  const nameOf = (id: string) => (id === mine ? 'You' : (money.people.find((p) => p.id === id)?.name ?? 'Someone'));
  const show = (amount: string) => formatMoney(amount, household.currency);

  const loadMore = () =>
    run(async () => {
      const page = await listExpenses(household.id, expenses.length);
      setMore([...more, ...page.filter((e) => !expenses.some((x) => x.id === e.id))]);
      setDone(page.length < pageSize);
    });

  return (
    <Card title="Expenses">
      {expenses.length === 0 ? (
        <ThemedText themeColor="textSecondary">Nothing here yet. Add the first expense.</ThemedText>
      ) : null}
      {expenses.map((e) => (
        <Link key={e.id} href={`/household/${household.id}/expense/${e.id}`} asChild>
          <Pressable role="link" accessibilityLabel={`${e.title}, ${show(e.total)}`} style={styles.expense}>
            <View style={styles.expenseText}>
              <ThemedText style={styles.name}>{e.title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {showDate(e.spent_on)} · {e.payers.map(nameOf).join(' and ')} paid
                {e.files > 0 ? ' · bill attached' : ''}
              </ThemedText>
            </View>
            <View style={styles.amounts}>
              <ThemedText style={styles.name}>{show(e.total)}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {mine && e.shares[mine] ? `your share ${show(e.shares[mine])}` : 'you are not on this'}
              </ThemedText>
            </View>
          </Pressable>
        </Link>
      ))}
      <ErrorText>{error}</ErrorText>
      {done ? null : <Button kind="secondary" label="Show older expenses" onPress={loadMore} busy={busy} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  main: { flex: 3 },
  side: { flex: 2 },
  total: { fontSize: 20, lineHeight: 28, fontWeight: 700 },
  expense: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.three, paddingVertical: Spacing.one, minHeight: 48 },
  expenseText: { flexShrink: 1 },
  amounts: { alignItems: 'flex-end' },
  name: { fontWeight: 600 },
});
