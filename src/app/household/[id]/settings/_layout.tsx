import { Stack } from 'expo-router';

import { SectionStack, useFirstPageOptions } from '@/components/section-stack';
import { useHouseholdId } from '@/lib/household-id';
import { useSession } from '@/lib/session';

export const unstable_settings = { anchor: 'index' };

export default function SettingsLayout() {
  const id = useHouseholdId();
  const isTrip = useSession().households?.find((h) => h.id === id)?.kind === 'trip';
  return (
    <SectionStack>
      <Stack.Screen name="index" options={useFirstPageOptions(isTrip ? 'Trip' : 'Household')} />
      <Stack.Screen name="categories" options={{ title: 'Categories' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
    </SectionStack>
  );
}
