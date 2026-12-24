import { Stack } from 'expo-router';

import { SectionStack, useFirstPageOptions } from '@/components/section-stack';

export const unstable_settings = { anchor: 'index' };

export default function SettingsLayout() {
  return (
    <SectionStack>
      <Stack.Screen name="index" options={useFirstPageOptions('Household')} />
      <Stack.Screen name="categories" options={{ title: 'Categories' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
    </SectionStack>
  );
}
