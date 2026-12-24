import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { AddCategoryRow, CategoryRow } from '@/components/category-rows';
import { AmountField } from '@/components/expense-form';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Columns, ErrorText, Loading, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import { localDate, showMonth } from '@/lib/dates';
import { compare, parseAmount } from '@/lib/money';
import {
  addOwnCategory,
  getMonth,
  listOwnCategories,
  removeOwnCategory,
  renameOwnCategory,
  saveBudgets,
  type BudgetChange,
} from '@/lib/personal';

/** Stands for the budget that covers every category. */
const everything = 'everything';

export default function Budgets() {
  const wide = useWide();
  const [today] = useState(() => localDate());
  // Only the boxes that were touched, so reloading never overwrites what somebody is typing.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const saving = useAction();
  const load = useCallback(async () => {
    const [month, categories] = await Promise.all([getMonth(today), listOwnCategories()]);
    const budgets = month.budgets.filter((b) => b.currency === month.currency);
    return {
      currency: month.currency,
      categories,
      saved: Object.fromEntries(budgets.map((b) => [b.category ?? everything, b.amount])) as Record<string, string>,
    };
  }, [today]);
  const { data, error, reload } = useLoader(load);

  if (!data) return <Screen>{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;
  const { currency, categories, saved } = data;

  const changes: (BudgetChange & { valid: boolean })[] = [everything, ...categories.map((c) => c.id)].flatMap((key) => {
    const text = typed[key]?.trim();
    if (text === undefined || text === (saved[key] ?? '')) return [];
    const amount = text ? parseAmount(text) : null;
    // Nothing, or zero, means no budget.
    const none = !text || (amount !== null && compare(amount, '0') === 0);
    return [{ category: key === everything ? null : key, amount: none ? null : amount, valid: none || amount !== null }];
  });
  const save = () =>
    saving.run(async () => {
      await saveBudgets(today, currency, changes.map(({ category, amount }) => ({ category, amount })));
      router.dismissTo('/money');
    });
  const box = (key: string, label: string) => (
    <View key={key} style={{ flexDirection: 'row' }}>
      <AmountField
        label={label}
        spoken={`Budget: ${label}`}
        placeholder="No budget"
        value={typed[key] ?? saved[key] ?? ''}
        onChange={(text) => setTyped((all) => ({ ...all, [key]: text }))}
      />
    </View>
  );

  return (
    <Screen narrow={!wide} onRefresh={reload}>
      <ThemedText themeColor="textSecondary">
        {`Amounts per month in ${currency}, from ${showMonth(today)} on. Earlier months keep the budget they had. Leave a box empty for no budget.`}
      </ThemedText>
      <ErrorText>{error}</ErrorText>
      <Columns
        main={
          <>
            <Card>{box(everything, 'Everything together')}</Card>
            <Card title="By category">
              <ThemedText type="small" themeColor="textSecondary">
                Household bills count too when their category has the same name, so Groceries includes your part of the
                household’s groceries.
              </ThemedText>
              {categories.map((c) => box(c.id, c.name))}
            </Card>
            <ErrorText>{saving.error}</ErrorText>
            <Button
              label="Save budgets"
              onPress={save}
              busy={saving.busy}
              disabled={changes.length === 0 || changes.some((c) => !c.valid)}
            />
          </>
        }
        side={
          <Card title="Your categories" list>
            {categories.map((c) => (
              <CategoryRow
                key={c.id}
                canEdit
                name={c.name}
                icon={c.icon ?? 'other'}
                removing="Your expenses in it stay, without a category. Its budget is removed."
                onRename={(name) => renameOwnCategory(c.id, name).then(reload)}
                onRemove={() => removeOwnCategory(c.id).then(reload)}
              />
            ))}
            <AddCategoryRow label="Add a category" onAdd={(name) => addOwnCategory(name).then(reload)} />
          </Card>
        }
      />
    </Screen>
  );
}
