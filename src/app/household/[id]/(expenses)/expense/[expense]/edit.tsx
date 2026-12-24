import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { ExpenseForm } from '@/components/expense-form';
import { ThemedText } from '@/components/themed-text';
import { ErrorText, Loading, Screen } from '@/components/ui';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import { listCategories } from '@/lib/categories';
import { getExpense, getMoney, type ExpenseDetail } from '@/lib/expenses';
import { getGroceries } from '@/lib/groceries';
import { useHouseholdId } from '@/lib/household-id';
import { useSession } from '@/lib/session';

export default function EditExpense() {
  const id = useHouseholdId();
  const { expense: expenseId } = useLocalSearchParams<{ expense: string }>();
  const { households, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const wide = useWide();
  // Keep the version first opened: if somebody else saves meanwhile, ours must be refused.
  const [opened, setOpened] = useState<ExpenseDetail | null>();
  const load = useCallback(async () => {
    const [expense, money, categories, groceries] = await Promise.all([
      getExpense(expenseId),
      getMoney(id),
      listCategories(id),
      getGroceries(id),
    ]);
    setOpened((first) => (first === undefined ? expense : first));
    return { money, categories, groceries };
  }, [id, expenseId]);
  const { data, error, reload } = useLoader(load);

  return (
    <Screen narrow={!wide}>
      <ErrorText>{error}</ErrorText>
      {opened === null ? <ThemedText>This expense has been deleted.</ThemedText> : null}
      {household && data && opened ? (
        <ExpenseForm
          household={household}
          {...data}
          me={session?.user.id}
          initial={opened}
          reload={reload}
          onSaved={() => router.dismissTo(`/household/${id}/expense/${expenseId}`)}
        />
      ) : error || opened === null ? null : (
        <Loading />
      )}
    </Screen>
  );
}
