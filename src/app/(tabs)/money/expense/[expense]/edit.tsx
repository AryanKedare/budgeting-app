import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { OwnMoneyForm } from '@/components/own-money-form';
import { ThemedText } from '@/components/themed-text';
import { ErrorText, Loading, Screen } from '@/components/ui';
import { useLoader } from '@/hooks/use-loader';
import { getChoices, getOwnExpense } from '@/lib/personal';

export default function EditOwnExpense() {
  const { expense: id } = useLocalSearchParams<{ expense: string }>();
  const load = useCallback(async () => {
    const [{ expense }, choices] = await Promise.all([getOwnExpense(id), getChoices()]);
    return { expense, choices };
  }, [id]);
  const { data, error, reload } = useLoader(load);

  return (
    <Screen>
      <ErrorText>{error}</ErrorText>
      {data && !data.expense ? <ThemedText>This expense has been deleted.</ThemedText> : null}
      {data?.expense ? (
        <OwnMoneyForm
          {...data.choices}
          editing={{ expense: data.expense }}
          reload={reload}
          onSaved={() => router.dismissTo(`/money/expense/${id}`)}
        />
      ) : data || error ? null : (
        <Loading />
      )}
    </Screen>
  );
}
