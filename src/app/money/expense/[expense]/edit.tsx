import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { OwnExpenseForm } from '@/components/own-expense-form';
import { ThemedText } from '@/components/themed-text';
import { ErrorText, Loading, Screen } from '@/components/ui';
import { useLoader } from '@/hooks/use-loader';
import { listOwnAccounts } from '@/lib/expenses';
import { getProfile } from '@/lib/households';
import { getOwnExpense, listOwnCategories } from '@/lib/personal';

export default function EditOwnExpense() {
  const { expense: id } = useLocalSearchParams<{ expense: string }>();
  const load = useCallback(async () => {
    const [{ expense }, profile, categories, accounts] = await Promise.all([
      getOwnExpense(id),
      getProfile(),
      listOwnCategories(),
      listOwnAccounts(),
    ]);
    return { expense, me: profile.id, currency: profile.currency, categories, accounts };
  }, [id]);
  const { data, error, reload } = useLoader(load);

  return (
    <Screen>
      <ErrorText>{error}</ErrorText>
      {data && !data.expense ? <ThemedText>This expense has been deleted.</ThemedText> : null}
      {data?.expense ? (
        <OwnExpenseForm
          me={data.me}
          currency={data.currency}
          categories={data.categories}
          accounts={data.accounts}
          initial={data.expense}
          reload={reload}
          onSaved={() => router.dismissTo(`/money/expense/${id}`)}
        />
      ) : data || error ? null : (
        <Loading />
      )}
    </Screen>
  );
}
