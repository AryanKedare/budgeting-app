import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { NoHousehold } from '@/components/no-household';
import { RecurringForm } from '@/components/recurring-form';
import { ErrorText, Loading, Screen } from '@/components/ui';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import { listCategories } from '@/lib/categories';
import { getMoney } from '@/lib/expenses';
import { useSession } from '@/lib/session';

export default function AddBill() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { households, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const wide = useWide();
  const load = useCallback(async () => {
    const [money, categories] = await Promise.all([getMoney(id), listCategories(id)]);
    return { money, categories };
  }, [id]);
  const { data, error, reload } = useLoader(load);
  if (!household) return <NoHousehold reload={reload} />;

  return (
    <Screen narrow={!wide}>
      <ErrorText>{error}</ErrorText>
      {data ? (
        <RecurringForm
          household={household}
          {...data}
          me={session?.user.id}
          reload={reload}
          onSaved={() => router.dismissTo(`/household/${id}/bills`)}
        />
      ) : error ? null : (
        <Loading />
      )}
    </Screen>
  );
}
