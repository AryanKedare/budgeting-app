import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { confirm } from '@/components/confirm';
import { OwnMoneyForm } from '@/components/own-money-form';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Loading, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { deleteOwnRecurring, getChoices, listOwnRecurring } from '@/lib/personal';

export default function RecurringItem() {
  const { item: id } = useLocalSearchParams<{ item: string }>();
  const load = useCallback(async () => {
    const [all, choices] = await Promise.all([listOwnRecurring(), getChoices()]);
    return { item: all.find((r) => r.id === id), choices };
  }, [id]);
  const { data, error, reload } = useLoader(load);
  const deleting = useAction();

  if (!data) return <Screen>{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;
  const { item, choices } = data;
  const back = () => router.dismissTo('/money/recurring');
  if (!item) {
    return (
      <Screen>
        <ThemedText>This does not repeat any more.</ThemedText>
        <Button label="See what repeats" onPress={back} />
      </Screen>
    );
  }
  const stop = async () => {
    if (!(await confirm(`Stop ${item.title}?`, 'It is not added again. What was added before stays.', 'Stop'))) return;
    await deleting.run(async () => {
      await deleteOwnRecurring(item.id);
      back();
    });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: item.title }} />
      <ThemedText themeColor="textSecondary">Changes count from the next date on. What was added before stays as it is.</ThemedText>
      <ErrorText>{error}</ErrorText>
      <OwnMoneyForm {...choices} editing={{ recurring: item }} reload={reload} onSaved={back} />
      <ErrorText>{deleting.error}</ErrorText>
      <Button kind="danger" label="Stop repeating" accessibilityLabel={`Stop repeating ${item.title}`} onPress={stop} busy={deleting.busy} />
    </Screen>
  );
}
