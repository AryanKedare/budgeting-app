import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { confirm } from '@/components/confirm';
import { NoHousehold } from '@/components/no-household';
import { ThemedText } from '@/components/themed-text';
import { Actions, Button, Card, Empty, ErrorText, Line, Loading, Row, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { findCategory, listCategories } from '@/lib/categories';
import { localDate, showDate } from '@/lib/dates';
import { getMoney } from '@/lib/expenses';
import { useHouseholdId } from '@/lib/household-id';
import { formatMoney } from '@/lib/money';
import { deleteBill, listBills, skipBill } from '@/lib/recurring';
import { describeDue, describeSchedule } from '@/lib/schedule';
import { useSession } from '@/lib/session';

export default function BillScreen() {
  const id = useHouseholdId();
  const { bill: billId } = useLocalSearchParams<{ bill: string }>();
  const { households, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const load = useCallback(async () => {
    const [bills, categories, money] = await Promise.all([listBills(id), listCategories(id), getMoney(id)]);
    return { bill: bills.find((b) => b.id === billId), categories, money };
  }, [id, billId]);
  const { data, error, reload } = useLoader(load);
  const { run, busy, error: failed } = useAction();

  if (!household) return <NoHousehold reload={reload} />;
  if (!data) return <Screen>{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;
  const { bill, categories, money } = data;
  const back = () => router.dismissTo(`/household/${id}/bills`);
  if (!bill) {
    return (
      <Screen>
        <Empty art="bulb" title="Bill not found" action={{ label: 'See all bills', icon: 'bills', onPress: back }}>
          This bill has been deleted.
        </Empty>
      </Screen>
    );
  }

  const me = session?.user.id;
  const canEdit = household.role === 'admin' || bill.createdBy === me;
  const show = (amount: string) => formatMoney(amount, household.currency);
  const nameOf = (person: string) => {
    const found = money.people.find((p) => p.id === person);
    return found?.userId === me ? 'You' : (found?.name ?? 'Someone');
  };
  const sharers = money.seats.filter((p) => bill.people.includes(p));
  const account = money.accounts.find((a) => a.id === bill.account);

  const skip = async () => {
    const ok = await confirm(
      `Skip ${bill.title} this time?`,
      `Nothing is recorded for ${showDate(bill.next_due)}, and it moves on to the next date.`,
      'Skip',
    );
    if (!ok) return;
    await run(async () => {
      await skipBill(bill.id, bill.next_due);
      await reload();
    });
  };
  const remove = async () => {
    const ok = await confirm(
      `Delete ${bill.title}?`,
      'It will not come up again. Expenses already recorded for it stay.',
      'Delete',
    );
    if (!ok) return;
    await run(async () => {
      await deleteBill(bill.id);
      back();
    });
  };

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: bill.title }} />
      <ErrorText>{error}</ErrorText>
      <Card>
        <ThemedText type="figure">{bill.amount ? show(bill.amount) : 'Amount varies'}</ThemedText>
        <ThemedText themeColor="textSecondary">
          {`${describeDue(bill.next_due, localDate())} · ${describeSchedule(bill).toLowerCase()}`}
        </ThemedText>
        <ErrorText>{failed}</ErrorText>
        <Actions>
          <Button
            label="Record payment"
            disabled={busy}
            onPress={() => router.push(`/household/${id}/add?bill=${bill.id}`, { withAnchor: true })}
          />
          {canEdit ? <Button kind="secondary" label="Skip this one" onPress={skip} disabled={busy} /> : null}
        </Actions>
      </Card>
      <Card title="Details">
        <Line label="Next due" value={showDate(bill.next_due)} />
        <Line label="Category" value={findCategory(categories, bill.category)?.fullName ?? 'None'} />
        <Line label="Split between" value={sharers.length > 0 ? sharers.map(nameOf).join(', ') : 'Everyone'} />
        <Line
          label="Usually paid by"
          value={bill.payer ? `${nameOf(bill.payer)}${account ? ` · ${account.name}` : ''}` : 'Not set'}
        />
      </Card>
      {bill.last ? (
        <Card title="Last payment" list>
          <Row
            title={showDate(bill.last.spent_on)}
            value={show(bill.last.total)}
            href={`/household/${id}/expense/${bill.last.expense}`}
          />
        </Card>
      ) : null}
      {canEdit ? (
        <Actions>
          <Button
            kind="secondary"
            label="Edit bill"
            onPress={() => router.push(`/household/${id}/bills/${bill.id}/edit`)}
            disabled={busy}
          />
          <Button kind="danger" label="Delete bill" onPress={remove} disabled={busy} />
        </Actions>
      ) : null}
    </Screen>
  );
}
