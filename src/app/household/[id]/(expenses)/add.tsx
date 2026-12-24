import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { ExpenseForm } from '@/components/expense-form';
import { NoHousehold } from '@/components/no-household';
import { ThemedText } from '@/components/themed-text';
import { TripCard } from '@/components/trip-card';
import { Empty, ErrorText, Loading, Screen } from '@/components/ui';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import { listCategories } from '@/lib/categories';
import { showDate } from '@/lib/dates';
import { getMoney } from '@/lib/expenses';
import { getGroceries } from '@/lib/groceries';
import { useHouseholdId } from '@/lib/household-id';
import { listBills, type RecurringBill } from '@/lib/recurring';
import { useSession } from '@/lib/session';
import { isOver } from '@/lib/trips';

export default function AddExpense() {
  const id = useHouseholdId();
  const { bill: billId } = useLocalSearchParams<{ bill?: string }>();
  const { households, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const wide = useWide();
  // Keep the bill first opened: if somebody else records it meanwhile, ours must be refused.
  const [opened, setOpened] = useState<RecurringBill | null>();
  const load = useCallback(async () => {
    const [money, categories, groceries, bills] = await Promise.all([
      getMoney(id),
      listCategories(id),
      getGroceries(id),
      billId ? listBills(id) : [],
    ]);
    setOpened((first) => (first === undefined ? (bills.find((b) => b.id === billId) ?? null) : first));
    return { money, categories, groceries };
  }, [id, billId]);
  const { data, error, reload } = useLoader(load);
  if (!household) return <NoHousehold reload={reload} />;
  if (isOver(household)) {
    return (
      <Screen>
        <TripCard household={household} />
      </Screen>
    );
  }
  const missing = Boolean(billId) && opened === null;

  return (
    <Screen narrow={!wide}>
      <ErrorText>{error}</ErrorText>
      {missing ? (
        <Empty
          art="bulb"
          title="Bill not found"
          action={{ label: 'See all bills', icon: 'bills', onPress: () => router.navigate(`/household/${id}/bills`) }}>
          This bill has been deleted.
        </Empty>
      ) : null}
      {opened ? (
        <ThemedText themeColor="textSecondary">
          {`Recording ${opened.title}, due ${showDate(opened.next_due)}. Check the details, then save.`}
        </ThemedText>
      ) : null}
      {data && opened !== undefined && !missing ? (
        <ExpenseForm
          household={household}
          {...data}
          me={session?.user.id}
          bill={opened ?? undefined}
          reload={reload}
          onSaved={(expense, photoFailed) =>
            router.replace(`/household/${id}/expense/${expense}${photoFailed ? '?photo=failed' : ''}`)
          }
        />
      ) : error || missing ? null : (
        <Loading />
      )}
    </Screen>
  );
}
