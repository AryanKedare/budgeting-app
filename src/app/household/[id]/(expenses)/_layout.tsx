import { Stack } from 'expo-router';

import { SectionStack, useFirstPageOptions } from '@/components/section-stack';

/** Opening an expense from a link still leaves the list behind it to go back to. */
export const unstable_settings = { anchor: 'index' };

export default function ExpensesLayout() {
  return (
    <SectionStack>
      <Stack.Screen name="index" options={useFirstPageOptions('Expenses')} />
      <Stack.Screen name="add" options={{ title: 'Add expense' }} />
      <Stack.Screen name="expense/[expense]/index" options={{ title: 'Expense' }} />
      <Stack.Screen name="expense/[expense]/edit" options={{ title: 'Edit expense' }} />
    </SectionStack>
  );
}
