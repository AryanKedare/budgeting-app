import { router } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';

import { isIcon } from '@/components/icon';
import { NoHousehold } from '@/components/no-household';
import { Button, Card, Columns, Empty, ErrorText, IconTile, Loading, Row, rowTextStart, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import { findCategory, listCategories } from '@/lib/categories';
import { localDate } from '@/lib/dates';
import { useHouseholdId } from '@/lib/household-id';
import { formatMoney } from '@/lib/money';
import { listBills, type RecurringBill } from '@/lib/recurring';
import { describeDue, describeSchedule } from '@/lib/schedule';
import { useSession } from '@/lib/session';

export default function Bills() {
  const id = useHouseholdId();
  const household = useSession().households?.find((h) => h.id === id);
  const load = useCallback(async () => {
    const [bills, categories] = await Promise.all([listBills(id), listCategories(id)]);
    return { bills, categories };
  }, [id]);
  const { data, error, reload } = useLoader(load);
  const wide = useWide();
  if (!household) return <NoHousehold reload={reload} />;

  const today = localDate();
  const due = data?.bills.filter((b) => b.next_due <= today) ?? [];
  const later = data?.bills.filter((b) => b.next_due > today) ?? [];
  const add = { label: 'Add bill', icon: 'add', onPress: () => router.push(`/household/${id}/bills/add`) } as const;

  const row = (bill: RecurringBill) => {
    const icon = findCategory(data?.categories ?? [], bill.category)?.icon;
    const show = (amount: string) => formatMoney(amount, household.currency);
    return (
      <Row
        key={bill.id}
        leading={<IconTile name={isIcon(icon) ? icon : 'bills'} />}
        title={bill.title}
        subtitle={`${describeDue(bill.next_due, today)} · ${describeSchedule(bill).toLowerCase()}`}
        value={bill.amount ? show(bill.amount) : 'Varies'}
        note={!bill.amount && bill.last ? `last time ${show(bill.last.total)}` : undefined}
        href={`/household/${id}/bills/${bill.id}`}
      />
    );
  };

  const dueNow = due.length > 0 ? (
    <Card title="Due now" list>
      {due.map((bill) => (
        <View key={bill.id}>
          {row(bill)}
          <View style={styles.record}>
            <Button
              small
              kind="secondary"
              label="Record payment"
              accessibilityLabel={`Record payment for ${bill.title}`}
              onPress={() => router.push(`/household/${id}/add?bill=${bill.id}`, { withAnchor: true })}
            />
          </View>
        </View>
      ))}
    </Card>
  ) : null;
  const comingUp = later.length > 0 ? (
    <Card title="Coming up" list>
      {later.map(row)}
    </Card>
  ) : null;

  return (
    <Screen onRefresh={reload} narrow={!wide} action={data?.bills.length ? add : undefined}>
      <ErrorText>{error}</ErrorText>
      {!data && !error ? <Loading /> : null}
      {data?.bills.length === 0 ? (
        <Empty art="bulb" title="No recurring bills yet" action={add}>
          Add rent, Wi-Fi or electricity once. When one is due it waits here, and recording it takes a tap or two.
        </Empty>
      ) : null}
      {dueNow ? <Columns main={dueNow} side={comingUp} /> : comingUp}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // In line with the text of the row above.
  record: { flexDirection: 'row', paddingLeft: rowTextStart, paddingRight: Spacing.three, paddingBottom: 12 },
});
