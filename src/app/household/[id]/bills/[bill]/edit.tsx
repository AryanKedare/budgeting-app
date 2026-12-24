import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { NoHousehold } from '@/components/no-household';
import { RecurringForm } from '@/components/recurring-form';
import { ThemedText } from '@/components/themed-text';
import { ErrorText, Loading, Screen } from '@/components/ui';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import { listCategories } from '@/lib/categories';
import { getMoney } from '@/lib/expenses';
import { useHouseholdId } from '@/lib/household-id';
import { listBills, type RecurringBill } from '@/lib/recurring';
import { useSession } from '@/lib/session';

export default function EditBill() {
  const id = useHouseholdId();
  const { bill: billId } = useLocalSearchParams<{ bill: string }>();
  const { households, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const wide = useWide();
  const [opened, setOpened] = useState<RecurringBill | null>();
  const load = useCallback(async () => {
    const [bills, money, categories] = await Promise.all([listBills(id), getMoney(id), listCategories(id)]);
    setOpened((first) => (first === undefined ? (bills.find((b) => b.id === billId) ?? null) : first));
    return { money, categories };
  }, [id, billId]);
  const { data, error, reload } = useLoader(load);
  if (!household) return <NoHousehold reload={reload} />;

  return (
    <Screen narrow={!wide}>
      <ErrorText>{error}</ErrorText>
      {opened === null ? <ThemedText>This bill has been deleted.</ThemedText> : null}
      {data && opened ? (
        <RecurringForm
          household={household}
          {...data}
          me={session?.user.id}
          initial={opened}
          reload={reload}
          onSaved={() => router.dismissTo(`/household/${id}/bills/${billId}`)}
        />
      ) : error || opened === null ? null : (
        <Loading />
      )}
    </Screen>
  );
}
