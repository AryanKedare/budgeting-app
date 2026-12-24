import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';

import { BillsCard } from '@/components/bills-card';
import { confirm } from '@/components/confirm';
import { ThemedText } from '@/components/themed-text';
import { Actions, Button, Card, ErrorText, Line, Loading, Row, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { addMonths, showDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { deleteOwnExpense, getOwnExpense, listOwnCategories } from '@/lib/personal';
import { useSession } from '@/lib/session';

export default function OwnExpenseScreen() {
  const { expense: id, bill } = useLocalSearchParams<{ expense: string; bill?: string }>();
  const me = useSession().session?.user.id;
  const load = useCallback(async () => {
    const [found, categories] = await Promise.all([getOwnExpense(id), listOwnCategories()]);
    return { ...found, categories };
  }, [id]);
  const { data, error, reload } = useLoader(load);
  const deleting = useAction();

  if (!data || !me) return <Screen>{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;
  const { expense, links, categories } = data;
  if (!expense) {
    return (
      <Screen>
        <ThemedText>This expense has been deleted.</ThemedText>
        <Button label="Back to your money" onPress={() => router.dismissTo('/money')} />
      </Screen>
    );
  }
  const remove = async () => {
    if (!(await confirm(`Delete "${expense.title}"?`, 'This also deletes its bills. It cannot be undone.', 'Delete'))) return;
    await deleting.run(async () => {
      await deleteOwnExpense(expense.id);
      router.dismissTo({ pathname: '/money', params: { month: addMonths(expense.spent_on, 0) } });
    });
  };

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: expense.title }} />
      <ErrorText>{error}</ErrorText>
      {bill === 'failed' && expense.files.length === 0 ? (
        <ErrorText>The expense is saved, but its bill could not be attached. You can add it under Attached bills.</ErrorText>
      ) : null}
      <Card>
        <View>
          <ThemedText type="figure">{formatMoney(expense.amount, expense.currency)}</ThemedText>
          <ThemedText themeColor="textSecondary">{`${showDate(expense.spent_on)} · only you can see this`}</ThemedText>
        </View>
        <Line label="Category" value={categories.find((c) => c.id === expense.category)?.name ?? 'Not set'} />
        <Line label="Paid from" value={expense.account_name ?? 'Not set'} />
        {expense.note ? <ThemedText>{expense.note}</ThemedText> : null}
      </Card>
      {expense.recurring ? (
        <Card list>
          <Row title="Added by itself" subtitle="Change or stop what repeats" href={`/money/recurring/${expense.recurring}`} />
        </Card>
      ) : null}
      <BillsCard shelf="personal" owner={me} expense={expense.id} links={links} canEdit reload={reload} />
      <ErrorText>{deleting.error}</ErrorText>
      <Actions>
        <Button
          kind="secondary"
          label="Edit expense"
          onPress={() => router.push(`/money/expense/${expense.id}/edit`)}
          disabled={deleting.busy}
        />
        <Button kind="danger" label="Delete expense" onPress={remove} busy={deleting.busy} />
      </Actions>
    </Screen>
  );
}
