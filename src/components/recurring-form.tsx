import { randomUUID } from 'expo-crypto';
import { useState } from 'react';

import { AccountPicker } from '@/components/account-picker';
import { CategoryPicker } from '@/components/category-picker';
import { DateField } from '@/components/date-field';
import { AmountField } from '@/components/expense-form';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ChipRow, Columns, ErrorText, Field } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import type { Category } from '@/lib/categories';
import { isDate, localDate } from '@/lib/dates';
import type { Money } from '@/lib/expenses';
import type { Household } from '@/lib/households';
import { compare, parseAmount } from '@/lib/money';
import { saveBill, type RecurringBill } from '@/lib/recurring';
import { describeSchedule, schedules, type Schedule } from '@/lib/schedule';

type Props = {
  household: Household;
  money: Money;
  categories: Category[];
  me?: string;
  initial?: RecurringBill;
  reload: () => Promise<void>;
  onSaved: (id: string) => void;
};

const soon = () => [
  { label: 'Today', date: localDate() },
  { label: 'Tomorrow', date: localDate(-1) },
  { label: 'In a week', date: localDate(-7) },
];

export function RecurringForm({ household, money, categories, me, initial, reload, onSaved }: Props) {
  const { run, busy, error } = useAction();
  // Fixed for the life of the form, so tapping Save again after a lost reply cannot add a copy.
  const [id] = useState(() => initial?.id ?? randomUUID());
  const people = money.people.filter((p) => p.active);
  const nameOf = (person: string) => {
    const found = people.find((p) => p.id === person);
    return found?.userId === me ? 'You' : (found?.name ?? 'Someone');
  };

  const [title, setTitle] = useState(initial?.title ?? '');
  const [category, setCategory] = useState(initial?.category ?? null);
  const [varies, setVaries] = useState(initial ? initial.amount === null : false);
  const [typed, setTyped] = useState(initial?.amount ?? '');
  const [schedule, setSchedule] = useState<Schedule>(
    initial ? { every: initial.every, unit: initial.unit } : { every: 1, unit: 'month' },
  );
  const [due, setDue] = useState(() => initial?.next_due ?? localDate());
  // Anybody who has moved out since is left out.
  const [sharers, setSharers] = useState(() => initial?.people.filter((id) => people.some((p) => p.id === id)) ?? []);
  const [payer, setPayer] = useState(() => people.find((p) => p.id === initial?.payer)?.id ?? null);
  const [account, setAccount] = useState(payer ? (initial?.account ?? null) : null);

  const amount = parseAmount(typed);
  const ready = title.trim() && isDate(due) && (varies || (amount && compare(amount, '0') > 0));
  const save = () =>
    run(async () => {
      await saveBill(household.id, id, {
        title: title.trim(),
        category,
        amount: varies ? null : amount,
        payer,
        account,
        people: sharers,
        ...schedule,
        next_due: due,
      });
      onSaved(id);
    });

  return (
    <Columns
      main={
        <>
          <Card>
            <Field label="What is it?" value={title} onChangeText={setTitle} placeholder="e.g. Wi-Fi" maxLength={120} />
            <CategoryPicker
              household={household.id}
              categories={categories}
              value={category}
              onChange={setCategory}
              reload={reload}
            />
          </Card>
          <Card title="Amount">
            <ChipRow label="Is it the same every time?">
              <Chip label="Same every time" selected={!varies} onPress={() => setVaries(false)} />
              <Chip label="It varies" selected={varies} onPress={() => setVaries(true)} />
            </ChipRow>
            {varies ? (
              <ThemedText type="small" themeColor="textSecondary">
                You enter the amount each time you record it, with last time shown beside it.
              </ThemedText>
            ) : (
              <AmountField label={`Amount (${household.currency})`} value={typed} onChange={setTyped} />
            )}
          </Card>
          <Card title="When">
            <ChipRow label="How often?">
              {schedules.map((s) => (
                <Chip
                  key={describeSchedule(s)}
                  label={describeSchedule(s)}
                  selected={s.every === schedule.every && s.unit === schedule.unit}
                  onPress={() => setSchedule(s)}
                />
              ))}
            </ChipRow>
            <DateField label="Next due date" value={due} onChange={setDue} quick={soon()} />
          </Card>
        </>
      }
      side={
        <>
          <Card title="Who">
            <ChipRow label="Split equally between">
              <Chip
                label="Everyone"
                accessibilityLabel="Split equally between everyone"
                selected={sharers.length === 0}
                onPress={() => setSharers([])}
              />
              {people.map((p) => {
                const selected = sharers.includes(p.id);
                return (
                  <Chip
                    key={p.id}
                    label={nameOf(p.id)}
                    accessibilityLabel={`Split equally between: ${nameOf(p.id)}`}
                    selected={selected}
                    onPress={() => setSharers(selected ? sharers.filter((x) => x !== p.id) : [...sharers, p.id])}
                  />
                );
              })}
            </ChipRow>
            <ChipRow label="Usually paid by (optional)">
              {people.map((p) => (
                <Chip
                  key={p.id}
                  label={nameOf(p.id)}
                  accessibilityLabel={`Usually paid by: ${nameOf(p.id)}`}
                  selected={payer === p.id}
                  onPress={() => {
                    setPayer(payer === p.id ? null : p.id);
                    setAccount(null);
                  }}
                />
              ))}
            </ChipRow>
            <AccountPicker
              key={payer}
              money={money}
              me={me}
              payer={people.find((p) => p.id === payer)}
              account={account}
              onChange={setAccount}
              reload={reload}
            />
            <ThemedText type="small" themeColor="textSecondary">
              These fill themselves in when you record the bill, and you can change them each time.
            </ThemedText>
          </Card>
          <ErrorText>{error}</ErrorText>
          <Button label={initial ? 'Save changes' : 'Save bill'} onPress={save} busy={busy} disabled={!ready} />
        </>
      }
    />
  );
}
