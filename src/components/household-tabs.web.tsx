import { useLocalSearchParams } from 'expo-router';

import { sectionsOf } from '@/components/sidebar';
import { PageWithTabBar } from '@/components/tab-bar';
import { HouseholdId } from '@/lib/household-id';
import { useSession } from '@/lib/session';

export function HouseholdTabs() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const household = useSession().households?.find((h) => h.id === id);
  return (
    <HouseholdId value={id}>
      <PageWithTabBar name={household?.name ?? ''} sections={household ? sectionsOf(household) : []} />
    </HouseholdId>
  );
}
