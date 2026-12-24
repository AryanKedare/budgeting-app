import { router, useLocalSearchParams } from 'expo-router';

import { OwnMoneyForm } from '@/components/own-money-form';
import { ThemedText } from '@/components/themed-text';
import { ErrorText, Loading, Screen } from '@/components/ui';
import { useLoader } from '@/hooks/use-loader';
import { addMonths } from '@/lib/dates';
import { getChoices } from '@/lib/personal';

/** `/money/add?what=income` starts with income, and `repeats` with something that adds itself. */
export default function AddOwnMoney() {
  const { what, repeats } = useLocalSearchParams<{ what?: string; repeats?: string }>();
  const { data, error, reload } = useLoader(getChoices);

  return (
    <Screen>
      <ThemedText themeColor="textSecondary">
        Only you can see this. To split something with others, add it in your household or trip instead.
      </ThemedText>
      <ErrorText>{error}</ErrorText>
      {data ? (
        <OwnMoneyForm
          {...data}
          start={{ what: what === 'income' && data.parts ? 'income' : undefined, repeats: Boolean(repeats && data.parts) }}
          reload={reload}
          onSaved={({ id, date, repeats: isRecurring, billFailed }) =>
            isRecurring
              ? router.dismissTo('/money/recurring')
              : billFailed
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
