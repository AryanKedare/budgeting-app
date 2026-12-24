import { Stack } from 'expo-router';

import { SectionStack, useFirstPageOptions } from '@/components/section-stack';

export const unstable_settings = { anchor: 'index' };

export default function BillsLayout() {
  return (
    <SectionStack>
      <Stack.Screen name="index" options={useFirstPageOptions('Bills')} />
      <Stack.Screen name="add" options={{ title: 'Add recurring bill' }} />
      <Stack.Screen name="[bill]/index" options={{ title: 'Recurring bill' }} />
      <Stack.Screen name="[bill]/edit" options={{ title: 'Edit recurring bill' }} />
    </SectionStack>
  );
}
