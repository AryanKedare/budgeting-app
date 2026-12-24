import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { AddCategoryRow, CategoryRow } from '@/components/category-rows';
import { AmountField } from '@/components/expense-form';
import { FlowBar, FlowLine, usePartColor, type Slice } from '@/components/money-flow';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Columns, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { useTheme } from '@/hooks/use-theme';
import { useWide } from '@/hooks/use-wide';
import { localDate, showMonth } from '@/lib/dates';
import { add, compare, formatMoney, parseAmount, subtract, type Decimal } from '@/lib/money';
import {
  addOwnCategory,
  addPart,
  getMonth,
  listOwnCategories,
  removeOwnCategory,
  removePart,
  renameOwnCategory,
  renamePart,
  saveBudgets,
  savePlan,
} from '@/lib/personal';
import { percentOf } from '@/lib/report';

/** Stands for the budget that covers every category. */
const everything = 'everything';
/** Stands for what you expect to receive. */
const income = 'income';

export default function Budgets() {
  const wide = useWide();
  const theme = useTheme();
  const partColor = usePartColor();
  const [today] = useState(() => localDate());
  // Only the boxes that were touched, so reloading never overwrites what somebody is typing.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const saving = useAction();
  const load = useCallback(async () => {
    const [month, categories] = await Promise.all([getMonth(today), listOwnCategories()]);
    const mine = <T extends { currency: string }>(all: T[] = []) => all.filter((x) => x.currency === month.currency);
    return {
      currency: month.currency,
      categories,
      parts: month.parts,
      saved: Object.fromEntries([
        ...mine(month.budgets).map((b) => [b.category ?? everything, b.amount]),
        ...mine(month.plan).map((p) => [p.part ?? income, p.amount]),
      ]) as Record<string, string>,
    };
  }, [today]);
  const { data, error, reload } = useLoader(load);

  if (!data) return <Screen>{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;
  const { currency, categories, saved } = data;
  const parts = (data.parts ?? []).map((p, place) => ({ ...p, place })).filter((p) => !p.removed);
  const show = (amount: Decimal) => formatMoney(amount.replace('-', ''), currency);

  /** What is in a box now. Nothing while it is empty or cannot be read. */
  const amountIn = (key: string) => parseAmount(typed[key] ?? saved[key] ?? '') ?? '0';
  const changesIn = (keys: string[]) =>
    keys.flatMap((key) => {
      const text = typed[key]?.trim();
      if (text === undefined || text === (saved[key] ?? '')) return [];
      const amount = text ? parseAmount(text) : null;
      // Nothing, or zero, means no budget.
      const none = !text || (amount !== null && compare(amount, '0') === 0);
      return [{ key, amount: none ? null : amount, valid: none || amount !== null }];
    });
  const budgets = changesIn([everything, ...categories.map((c) => c.id)]);
  const plan = changesIn([income, ...parts.map((p) => p.id)]);
  const changes = [...budgets, ...plan];
  const save = () =>
    saving.run(async () => {
      if (plan.length > 0) {
        await savePlan(today, currency, plan.map(({ key, amount }) => ({ part: key === income ? null : key, amount })));
      }
      if (budgets.length > 0) {
        await saveBudgets(today, currency, budgets.map(({ key, amount }) => ({ category: key === everything ? null : key, amount })));
      }
      router.dismissTo('/money');
    });

  const expected = amountIn(income);
  const box = (key: string, label: string, options: { placeholder?: string; spoken?: string; share?: boolean } = {}) => {
    const percent = options.share && compare(amountIn(key), '0') > 0 ? percentOf(amountIn(key), expected) : null;
    return (
      <View key={key} style={{ flexDirection: 'row' }}>
        <AmountField
          label={label}
          spoken={options.spoken ?? `Budget: ${label}`}
          placeholder={options.placeholder ?? 'No budget'}
          hint={percent ? `${percent} of your income` : undefined}
          value={typed[key] ?? saved[key] ?? ''}
          onChange={(text) => setTyped((all) => ({ ...all, [key]: text }))}
        />
      </View>
    );
  };

  const slices: Slice[] = [
    { key: everything, name: 'Spending', color: theme.own, amount: amountIn(everything) },
    ...parts.map((p) => ({ key: p.id, name: p.name, color: partColor(p.place), amount: amountIn(p.id) })),
  ];
  const total = add('0', ...slices.map((s) => s.amount));
  const left = subtract(expected, total);
  const over = compare(left, '0') < 0;
  const overview = compare(expected, '0') > 0 || compare(total, '0') > 0 ? (
    <Card title="Your plan">
      <FlowBar slices={slices} whole={over ? total : expected} />
      <View aria-live="polite" style={{ gap: 10 }}>
        {slices.filter((s) => compare(s.amount, '0') > 0).map((s) => (
          <FlowLine key={s.key} name={s.name} color={s.color} percent={percentOf(s.amount, expected)} amount={show(s.amount)} />
        ))}
        {compare(expected, '0') > 0 ? (
          <FlowLine
            name={over ? 'More than you expect to receive' : compare(left, '0') === 0 ? 'Every bit has a place' : 'Not planned yet'}
            danger={over}
            percent={over ? null : percentOf(left, expected)}
            amount={show(left)}
          />
        ) : null}
      </View>
    </Card>
  ) : null;

  return (
    <Screen narrow={!wide} onRefresh={reload}>
      <ThemedText themeColor="textSecondary">
        {`Amounts per month in ${currency}, from ${showMonth(today)} on. Earlier months keep the budget they had. Leave a box empty for no budget.`}
      </ThemedText>
      <ErrorText>{error}</ErrorText>
      <Columns
        main={
          <>
            {data.parts ? (
              <>
                <Card title="What comes in">
                  {box(income, 'Income you expect each month', { placeholder: 'e.g. 3000', spoken: 'Income you expect each month' })}
                </Card>
                <Card title="Where it goes">
                  {box(everything, 'Spending', { share: true })}
                  {parts.map((p) => box(p.id, p.name, { share: true, placeholder: 'Nothing planned' }))}
                  <AddCategoryRow inCard label="Add your own part" onAdd={(name) => addPart(name).then(reload)} />
                </Card>
                {wide ? null : overview}
              </>
            ) : (
              <Card>{box(everything, 'Everything together')}</Card>
            )}
            <Card title={data.parts ? 'Spending by category' : 'By category'}>
              <ThemedText type="small" themeColor="textSecondary">
                Shared bills count too when their category has the same name, so Groceries includes your part of the
                household’s groceries.
              </ThemedText>
              {categories.map((c) => box(c.id, c.name))}
            </Card>
            <ErrorText>{saving.error}</ErrorText>
            <Button
              label="Save budget"
              onPress={save}
              busy={saving.busy}
              disabled={changes.length === 0 || changes.some((c) => !c.valid)}
            />
          </>
        }
        side={
          <View style={{ gap: Spacing.four }}>
            {wide ? overview : null}
            {data.parts ? (
              <Card title="Your parts" list>
                {parts.map((p) => (
                  <CategoryRow
                    key={p.id}
                    canEdit
                    name={p.name}
                    icon={p.icon ?? 'other'}
                    removing="What already went to it stays in earlier months. Its plan and anything that repeats for it stop."
                    onRename={(name) => renamePart(p.id, name).then(reload)}
                    onRemove={() => removePart(p.id).then(reload)}
                  />
                ))}
              </Card>
            ) : null}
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
          </View>
        }
      />
    </Screen>
  );
}
