import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { useWindowDimensions } from 'react-native';

import { ExpenseForm } from '@/components/expense-form';
import { ErrorText, Loading, Screen } from '@/components/ui';
import { WideLayoutWidth } from '@/constants/theme';
import { useLoader } from '@/hooks/use-loader';
import { getMoney } from '@/lib/expenses';
import { useSession } from '@/lib/session';

export default function AddExpense() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { households, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const wide = useWindowDimensions().width >= WideLayoutWidth;
  const { data: money, error, reload } = useLoader(useCallback(() => getMoney(id), [id]));

  return (
    <Screen narrow={!wide}>
      <ErrorText>{error}</ErrorText>
      {household && money ? (
        <ExpenseForm
          household={household}
          money={money}
          me={session?.user.id}
          reload={reload}
          onSaved={(expense, photoFailed) =>
            router.replace(`/household/${id}/expense/${expense}${photoFailed ? '?photo=failed' : ''}`)
          }
        />
      ) : error ? null : (
        <Loading />
      )}
    </Screen>
  );
}
