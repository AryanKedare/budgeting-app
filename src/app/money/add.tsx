import { router } from 'expo-router';
import { useCallback } from 'react';

import { OwnExpenseForm } from '@/components/own-expense-form';
import { ThemedText } from '@/components/themed-text';
import { ErrorText, Loading, Screen } from '@/components/ui';
import { useLoader } from '@/hooks/use-loader';
import { addMonths } from '@/lib/dates';
import { listOwnAccounts } from '@/lib/expenses';
import { getProfile } from '@/lib/households';
import { listOwnCategories } from '@/lib/personal';

export default function AddOwnExpense() {
  const load = useCallback(async () => {
    const [profile, categories, accounts] = await Promise.all([getProfile(), listOwnCategories(), listOwnAccounts()]);
    return { me: profile.id, currency: profile.currency, categories, accounts };
  }, []);
  const { data, error, reload } = useLoader(load);

  return (
    <Screen>
      <ThemedText themeColor="textSecondary">
        Only you can see this. To split something with the people you live with, add it in your household instead.
      </ThemedText>
      <ErrorText>{error}</ErrorText>
      {data ? (
        <OwnExpenseForm
          {...data}
          reload={reload}
          onSaved={({ id, date, billFailed }) =>
            billFailed
              ? router.replace(`/money/expense/${id}?bill=failed`)
              : router.dismissTo({ pathname: '/money', params: { month: addMonths(date, 0) } })
          }
        />
      ) : error ? null : (
        <Loading />
      )}
    </Screen>
  );
}
