import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { confirm } from '@/components/confirm';
import { OwnMoneyForm } from '@/components/own-money-form';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Loading, Row, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { addMonths } from '@/lib/dates';
import { deleteMove, getChoices, getMove } from '@/lib/personal';

/** Income, or money put in a part. */
export default function EntryScreen() {
  const { entry: id } = useLocalSearchParams<{ entry: string }>();
  const load = useCallback(async () => {
    const [move, choices] = await Promise.all([getMove(id), getChoices()]);
    return { move, choices };
  }, [id]);
  const { data, error, reload } = useLoader(load);
  const deleting = useAction();

  if (!data) return <Screen>{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;
  const { move, choices } = data;
  if (!move) {
    return (
      <Screen>
        <ThemedText>This has been deleted.</ThemedText>
        <Button label="Back to your money" onPress={() => router.dismissTo('/money')} />
      </Screen>
    );
  }
  const back = (date: string) => router.dismissTo({ pathname: '/money', params: { month: addMonths(date, 0) } });
  const remove = async () => {
    if (!(await confirm(`Delete "${move.title}"?`, 'It cannot be undone.', 'Delete'))) return;
    await deleting.run(async () => {
      await deleteMove(move.id);
      back(move.moved_on);
    });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: move.title }} />
      <ErrorText>{error}</ErrorText>
      {move.recurring ? (
        <Card list>
          <Row title="Added by itself" subtitle="Change or stop what repeats" href={`/money/recurring/${move.recurring}`} />
        </Card>
      ) : null}
      <OwnMoneyForm {...choices} editing={{ move }} reload={reload} onSaved={({ date }) => back(date)} />
      <ErrorText>{deleting.error}</ErrorText>
      <Button kind="danger" label="Delete" accessibilityLabel={`Delete ${move.title}`} onPress={remove} busy={deleting.busy} />
    </Screen>
  );
}
