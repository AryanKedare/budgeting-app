import { Stack } from 'expo-router';

import { SectionStack, useFirstPageOptions } from '@/components/section-stack';

export const unstable_settings = { anchor: 'index' };

export default function GroceriesLayout() {
  return (
    <SectionStack>
      <Stack.Screen name="index" options={useFirstPageOptions('Groceries')} />
      <Stack.Screen name="add" options={{ title: 'Track an item' }} />
      <Stack.Screen name="stores" options={{ title: 'Stores' }} />
      <Stack.Screen name="[product]" options={{ title: 'Item' }} />
    </SectionStack>
  );
}
