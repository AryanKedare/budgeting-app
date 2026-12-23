import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { useWindowDimensions } from 'react-native';

import { ExpenseForm } from '@/components/expense-form';
import { ThemedText } from '@/components/themed-text';
import { ErrorText, Loading, Screen } from '@/components/ui';
import { WideLayoutWidth } from '@/constants/theme';
import { useLoader } from '@/hooks/use-loader';
import { getExpense, getMoney, type ExpenseDetail } from '@/lib/expenses';
import { useSession } from '@/lib/session';

export default function EditExpense() {
  const { id, expense: expenseId } = useLocalSearchParams<{ id: string; expense: string }>();
  const { households, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const wide = useWindowDimensions().width >= WideLayoutWidth;
  // Keep the version first opened: if somebody else saves meanwhile, ours must be refused.
  const [opened, setOpened] = useState<ExpenseDetail | null>();
  const load = useCallback(async () => {
    const [expense, money] = await Promise.all([getExpense(expenseId), getMoney(id)]);
    setOpened((first) => (first === undefined ? expense : first));
    return money;
  }, [id, expenseId]);
  const { data: money, error, reload } = useLoader(load);

  return (
    <Screen narrow={!wide}>
      <ErrorText>{error}</ErrorText>
      {opened === null ? <ThemedText>This expense has been deleted.</ThemedText> : null}
      {household && money && opened ? (
        <ExpenseForm
          household={household}
          money={money}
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
