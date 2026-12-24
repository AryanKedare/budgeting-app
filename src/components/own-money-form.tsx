import { randomUUID } from 'expo-crypto';
import { getCalendars } from 'expo-localization';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AccountPicker } from '@/components/account-picker';
import { AttachButtons } from '@/components/bills-card';
import { DateField } from '@/components/date-field';
import { AmountField } from '@/components/expense-form';
import { isIcon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ChipRow, ErrorText, Field } from '@/components/ui';
import { look, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { uploadBill, type PickedBill } from '@/lib/bills';
import { addMonths, isDate, localDate, showDate } from '@/lib/dates';
import type { OwnAccount } from '@/lib/expenses';
import { compare, parseAmount } from '@/lib/money';
import {
  addOwnCategory,
  addPart,
  saveMove,
  saveOwnExpense,
  saveOwnRecurring,
  type OwnCategory,
  type OwnExpense,
  type OwnMove,
  type OwnRecurring,
} from '@/lib/personal';
import type { Part } from '@/lib/report';
import { describeSchedule, dueBy, schedules, type Schedule } from '@/lib/schedule';

const timezone = getCalendars()[0]?.timeZone ?? 'UTC';

/** What is being changed. Nothing when adding. */
export type Editing = { expense: OwnExpense } | { move: OwnMove } | { recurring: OwnRecurring };
type Saved = { id: string; date: string; repeats: boolean; billFailed: boolean };

type Props = {
  me: string;
  /** Your currency now. Something being edited keeps the one it was saved with. */
  currency: string;
  categories: OwnCategory[];
  accounts: OwnAccount[];
  /** Missing until the database has income and recurring payments. Only expenses can be added then. */
  parts?: Part[];
  editing?: Editing;
  /** What to start with when adding. */
  start?: { what?: 'income'; repeats?: boolean };
  reload: () => Promise<void>;
  onSaved: (saved: Saved) => void;
};

/** Payments many people have, with the category each belongs in if there still is one. */
const commonBills: { title: string; category: string; icon: IconName }[] = [
  { title: 'Health insurance', category: 'Health', icon: 'health' },
  { title: 'Mobile bill', category: 'Home bills', icon: 'phone' },
  { title: 'Car insurance', category: 'Transport', icon: 'insurance' },
  { title: 'Rent', category: 'Home bills', icon: 'rent' },
  { title: 'Gym', category: 'Health', icon: 'fun' },
  { title: 'Streaming', category: 'Fun', icon: 'subscriptions' },
];
const commonIncome = ['Salary', 'Freelance work', 'Pension'];

const comingUp = () => [
  { label: 'Today', date: localDate() },
  { label: 'Tomorrow', date: localDate(-1) },
  { label: '1st of next month', date: addMonths(localDate(), 1) },
];

/** The same fields whatever is being edited. */
function fieldsOf(editing?: Editing) {
  if (!editing) return undefined;
  if ('expense' in editing) return { ...editing.expense, what: 'expense', date: editing.expense.spent_on };
  if ('move' in editing) return { ...editing.move, what: editing.move.part ?? 'income', category: null, date: editing.move.moved_on };
  const { recurring: r } = editing;
  return { ...r, what: r.part ?? r.kind, date: r.next_due, note: '', account_name: null };
}

/**
 * Anything about your own money: an expense, income, or an amount for savings and the like. Once, or
 * again and again by itself. One amount, nobody to split it with.
 */
export function OwnMoneyForm({ me, currency: current, categories, accounts, parts, editing, start, reload, onSaved }: Props) {
  const { run, busy, error } = useAction();
  const [initial] = useState(() => fieldsOf(editing));
  const schedule = editing && 'recurring' in editing ? editing.recurring : undefined;
  // Fixed for the life of the form, so tapping Save again after a lost reply cannot add a copy.
  const [id] = useState(() => initial?.id ?? randomUUID());
  const [currency] = useState(initial?.currency ?? current);
  /** 'expense', 'income', or the id of a part. */
  const [what, setWhat] = useState<string>(initial?.what ?? start?.what ?? 'expense');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [typed, setTyped] = useState(initial?.amount ?? '');
  const [category, setCategory] = useState(initial?.category ?? null);
  const [date, setDate] = useState(() => initial?.date ?? localDate());
  const [repeat, setRepeat] = useState<Schedule | null>(
    schedule ? { every: schedule.every, unit: schedule.unit } : start?.repeats ? { every: 1, unit: 'month' } : null,
  );
  const [account, setAccount] = useState(initial?.account ?? null);
  const [note, setNote] = useState(initial?.note ?? '');
  const [bill, setBill] = useState<PickedBill | null>(null);

  const isExpense = what === 'expense';
  const part = parts?.find((p) => p.id === what);
  const name = title.trim() || part?.name || '';
  const amount = parseAmount(typed);
  const ready = name && amount && compare(amount, '0') > 0 && isDate(date);
  const already = repeat && isDate(date) ? dueBy(date, repeat, localDate()) : 0;

  const save = () =>
    run(async () => {
      if (!amount) return;
      const shared = { title: name, amount, currency, account };
      const partId = part?.id ?? null;
      const ownCategory = isExpense ? category : null;
      let billFailed = false;
      if (repeat) {
        const kind = isExpense ? 'expense' : part ? 'part' : 'income';
        await saveOwnRecurring(id, { ...shared, ...repeat, kind, category: ownCategory, part: partId, next_due: date, timezone });
      } else {
        const once = { ...shared, note: note.trim(), account_name: initial?.account_name ?? null };
        if (isExpense) await saveOwnExpense(id, { ...once, category: ownCategory, spent_on: date }, !editing);
        else await saveMove(id, { ...once, part: partId, moved_on: date }, !editing);
        // The expense is safe by now, so a file that fails must not look like a failed save.
        if (bill && isExpense) billFailed = await uploadBill('personal', me, id, bill).then(() => false, () => true);
      }
      onSaved({ id, date, repeats: Boolean(repeat), billFailed });
    });

  // Changing what something is would mean moving it, so that is only offered while adding. Money put
  // in one part can still go to another.
  const kinds = !parts || (editing && !part) ? null : (
    <Card>
      <ChipRow label={editing ? 'Where did it go?' : 'What do you want to add?'}>
        {editing ? null : (
          <>
            <Chip label="Expense" icon="expenses" selected={isExpense} onPress={() => setWhat('expense')} />
            <Chip label="Income" icon="income" selected={what === 'income'} onPress={() => setWhat('income')} />
          </>
        )}
        {parts
          .filter((p) => !p.removed || p.id === initial?.what)
          .map((p) => (
            <Chip
              key={p.id}
              label={p.name}
              icon={isIcon(p.icon) ? p.icon : 'other'}
              selected={what === p.id}
              onPress={() => setWhat(p.id)}
            />
          ))}
        <NewChip label="New" spoken="New part, such as a pension" field="Name, such as Pension or Car" onAdd={async (text) => {
          const added = await addPart(text);
          await reload();
          setWhat(added);
        }} />
      </ChipRow>
      {part && !editing ? (
        <ThemedText type="small" themeColor="textSecondary">
          {`Counts as money that went to ${part.name}, not as spending.`}
        </ThemedText>
      ) : null}
    </Card>
  );

  return (
    <>
      {kinds}
      <Card>
        {repeat && isExpense && !editing ? (
          <ChipRow label="Common ones">
            {commonBills.map((b) => (
              <Chip
                key={b.title}
                label={b.title}
                icon={b.icon}
                selected={title === b.title}
                onPress={() => {
                  setTitle(b.title);
                  setCategory(categories.find((c) => c.name === b.category)?.id ?? null);
                }}
              />
            ))}
          </ChipRow>
        ) : null}
        {what === 'income' && !editing ? (
          <ChipRow label="Common ones">
            {commonIncome.map((label) => (
              <Chip key={label} label={label} selected={title === label} onPress={() => setTitle(label)} />
            ))}
          </ChipRow>
        ) : null}
        <Field
          label={part ? 'Name (optional)' : repeat || !isExpense ? 'What is it?' : 'What was it?'}
          value={title}
          onChangeText={setTitle}
          placeholder={part?.name ?? (what === 'income' ? 'e.g. Salary' : repeat ? 'e.g. Health insurance' : 'e.g. Running shoes')}
          maxLength={120}
        />
        <View style={styles.row}>
          <AmountField label={`Amount (${currency})`} value={typed} onChange={setTyped} />
        </View>
        {parts && (!editing || schedule) ? (
          <ChipRow label={schedule ? 'How often?' : 'Does it repeat?'}>
            {schedule ? null : <Chip label="Just once" selected={!repeat} onPress={() => setRepeat(null)} />}
            {schedules.map((s) => (
              <Chip
                key={describeSchedule(s)}
                label={describeSchedule(s)}
                selected={repeat?.every === s.every && repeat.unit === s.unit}
                onPress={() => setRepeat(s)}
              />
            ))}
          </ChipRow>
        ) : null}
        <DateField
          label={schedule ? 'Next date' : repeat ? 'First date' : 'Date'}
          value={date}
          onChange={setDate}
          quick={repeat ? comingUp() : undefined}
        />
        {repeat && isDate(date) ? (
          <ThemedText type="small" themeColor="textSecondary" aria-live="polite">
            {already > 1
              ? `${already} of these dates have come already. They are added when you save, and the next ones by themselves.`
              : `Adds itself ${describeSchedule(repeat).toLowerCase()}, from ${date === localDate() ? 'today' : showDate(date)} on. No money is moved: this only keeps track.`}
          </ThemedText>
        ) : null}
      </Card>
      <Card>
        {isExpense ? (
          <ChipRow label="Category (optional)">
            {categories.map((c) => (
              <Chip
                key={c.id}
                label={c.name}
                icon={isIcon(c.icon) ? c.icon : 'other'}
                accessibilityLabel={`Category: ${c.name}`}
                selected={category === c.id}
                onPress={() => setCategory(category === c.id ? null : c.id)}
              />
            ))}
            <NewChip label="New" spoken="New category" field="New category" onAdd={async (text) => {
              const created = await addOwnCategory(text);
              await reload();
              setCategory(created.id);
            }} />
          </ChipRow>
        ) : null}
        <AccountPicker
          money={{ accounts: accounts.map((a) => ({ id: a.id, name: a.name, ownerId: me })) }}
          payer={{ userId: me, name: '' }}
          me={me}
          account={account}
          label={what === 'income' ? 'Paid into' : undefined}
          // Only when the account itself is gone; clearing one that still exists really clears it.
          keptName={initial?.account ? null : initial?.account_name}
          onChange={setAccount}
          reload={reload}
        />
        {repeat ? null : (
          <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={1000} multiline style={styles.note} />
        )}
      </Card>
      {isExpense && !repeat && !editing ? (
        <Card title="Bill (optional)">
          {bill ? (
            <View style={styles.bill}>
              <ThemedText style={styles.shrink}>{`${bill.isPdf ? 'PDF' : 'Photo'} chosen. It is attached when you save.`}</ThemedText>
              <Button small kind="plain" label="Remove" accessibilityLabel="Remove bill" onPress={() => setBill(null)} disabled={busy} />
            </View>
          ) : (
            <AttachButtons onPick={setBill} />
          )}
        </Card>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button
        label={editing ? 'Save changes' : repeat ? 'Save and repeat' : isExpense ? 'Save expense' : `Save ${part?.name ?? 'income'}`}
        onPress={save}
        busy={busy}
        disabled={!ready}
      />
    </>
  );
}

type NewChipProps = { label: string; spoken: string; field: string; onAdd: (name: string) => Promise<void> };

/** The last chip in a row: turns into a box for the name of a new one. */
function NewChip({ label, spoken, field, onAdd }: NewChipProps) {
  const [name, setName] = useState<string>();
  const { run, busy, error } = useAction();
  if (name === undefined) {
    return <Chip label={label} icon="add" accessibilityLabel={spoken} selected={false} onPress={() => setName('')} />;
  }
  const add = () =>
    run(async () => {
      await onAdd(name.trim());
      setName(undefined);
    });
  return (
    <View style={styles.adding}>
      <Field label={field} value={name} onChangeText={setName} maxLength={40} autoFocus />
      <ErrorText>{error}</ErrorText>
      <View style={styles.row}>
        <Button small label="Add" accessibilityLabel={`Add ${field.toLowerCase()}`} onPress={add} busy={busy} disabled={!name.trim()} />
        <Button small kind="plain" label="Cancel" onPress={() => setName(undefined)} disabled={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.two },
  adding: { width: '100%', gap: Spacing.two, paddingTop: Spacing.one },
  note: { minHeight: 88, paddingTop: look === 'android' ? 26 : 12, textAlignVertical: 'top' },
  bill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  shrink: { flexShrink: 1 },
});
