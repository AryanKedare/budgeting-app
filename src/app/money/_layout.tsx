import { Stack } from 'expo-router';

import { SectionStack, useFirstPageOptions } from '@/components/section-stack';

/** Opening an expense from a link still leaves the report behind it to go back to. */
export const unstable_settings = { anchor: 'index' };

/** Your own money. Nobody else sees any of it. */
export default function MoneyLayout() {
  return (
    <SectionStack>
      <Stack.Screen name="index" options={useFirstPageOptions('Your money')} />
      <Stack.Screen name="add" options={{ title: 'Add to your money' }} />
      <Stack.Screen name="budgets" options={{ title: 'Your budget' }} />
      <Stack.Screen name="recurring/index" options={{ title: 'Recurring' }} />
      <Stack.Screen name="recurring/[item]" options={{ title: 'Recurring' }} />
      <Stack.Screen name="entry/[entry]" options={{ title: 'Income' }} />
      <Stack.Screen name="expense/[expense]/index" options={{ title: 'Expense' }} />
      <Stack.Screen name="expense/[expense]/edit" options={{ title: 'Edit expense' }} />
    </SectionStack>
  );
}
