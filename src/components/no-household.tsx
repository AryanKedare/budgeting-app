import { router } from 'expo-router';

import { Empty, ErrorText, Loading, Screen } from '@/components/ui';
import { useSession } from '@/lib/session';

/** Stands in for a household's page while households load, or when this one is not yours. */
export function NoHousehold({ reload }: { reload: () => Promise<void> }) {
  const { households, householdsError } = useSession();
  if (!households) return <Screen>{householdsError ? <ErrorText>{householdsError}</ErrorText> : <Loading />}</Screen>;
  return (
    <Screen onRefresh={reload}>
      <Empty
        icon="home"
        title="Household not found"
        action={{ label: 'See your households', icon: 'households', onPress: () => router.dismissTo('/') }}>
        It does not exist, or you are no longer in it.
      </Empty>
    </Screen>
  );
}
