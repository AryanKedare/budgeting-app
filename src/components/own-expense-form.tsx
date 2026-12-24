import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AccountPicker } from '@/components/account-picker';
import { AttachButtons } from '@/components/bills-card';
import { DateField } from '@/components/date-field';
import { AmountField } from '@/components/expense-form';
import { isIcon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ChipRow, ErrorText, Field } from '@/components/ui';
import { look, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { uploadBill, type PickedBill } from '@/lib/bills';
import { isDate, localDate } from '@/lib/dates';
import type { OwnAccount } from '@/lib/expenses';
import { compare, parseAmount } from '@/lib/money';
import { addOwnCategory, saveOwnExpense, type OwnCategory, type OwnExpense } from '@/lib/personal';

type Props = {
  me: string;
  /** Your currency now. An expense being edited keeps the one it was saved with. */
  currency: string;
  categories: OwnCategory[];
  accounts: OwnAccount[];
  initial?: OwnExpense;
  reload: () => Promise<void>;
  onSaved: (saved: { id: string; date: string; billFailed: boolean }) => void;
};

/** An expense of your own: one amount, nobody to split it with. */
export function OwnExpenseForm({ me, currency: current, categories, accounts, initial, reload, onSaved }: Props) {
  const { run, busy, error } = useAction();
  // Fixed for the life of the form, so tapping Save again after a lost reply cannot add a copy.
  const [id] = useState(() => initial?.id ?? randomUUID());
  const [currency] = useState(initial?.currency ?? current);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [typed, setTyped] = useState(initial?.amount ?? '');
  const [category, setCategory] = useState(initial?.category ?? null);
  const [date, setDate] = useState(() => initial?.spent_on ?? localDate());
  const [account, setAccount] = useState(initial?.account ?? null);
  const [note, setNote] = useState(initial?.note ?? '');
  const [bill, setBill] = useState<PickedBill | null>(null);

  const amount = parseAmount(typed);
  const ready = title.trim() && amount && compare(amount, '0') > 0 && isDate(date);
  const save = () =>
    run(async () => {
      if (!amount) return;
      await saveOwnExpense(
        id,
        {
          title: title.trim(),
          category,
          amount,
          currency,
          spent_on: date,
          note: note.trim(),
          account,
          account_name: initial?.account_name ?? null,
        },
        !initial,
      );
      // The expense is safe by now, so a file that fails must not look like a failed save.
      const billFailed = bill ? await uploadBill('personal', me, id, bill).then(() => false, () => true) : false;
      onSaved({ id, date, billFailed });
    });

  return (
    <>
      <Card>
        <Field label="What was it?" value={title} onChangeText={setTitle} placeholder="e.g. Running shoes" maxLength={120} />
        <View style={styles.row}>
          <AmountField label={`Amount (${currency})`} value={typed} onChange={setTyped} />
        </View>
        <DateField label="Date" value={date} onChange={setDate} />
      </Card>
      <Card>
        <Categories categories={categories} value={category} onChange={setCategory} reload={reload} />
        <AccountPicker
          money={{ accounts: accounts.map((a) => ({ id: a.id, name: a.name, ownerId: me })) }}
          payer={{ userId: me, name: '' }}
          me={me}
          account={account}
          // Only when the account itself is gone; clearing one that still exists really clears it.
          keptName={initial?.account ? null : initial?.account_name}
          onChange={setAccount}
          reload={reload}
        />
        <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={1000} multiline style={styles.note} />
      </Card>
      {initial ? null : (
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
      )}
      <ErrorText>{error}</ErrorText>
      <Button label={initial ? 'Save changes' : 'Save expense'} onPress={save} busy={busy} disabled={!ready} />
    </>
  );
}

type CategoriesProps = {
  categories: OwnCategory[];
  value: string | null;
  onChange: (category: string | null) => void;
  reload: () => Promise<void>;
};

function Categories({ categories, value, onChange, reload }: CategoriesProps) {
  const [name, setName] = useState<string>();
  const { run, busy, error } = useAction();
  const add = () =>
    run(async () => {
      const created = await addOwnCategory(name!.trim());
      await reload();
      onChange(created.id);
      setName(undefined);
    });
  return (
    <>
      <ChipRow label="Category (optional)">
        {categories.map((c) => (
          <Chip
            key={c.id}
            label={c.name}
            icon={isIcon(c.icon) ? c.icon : 'other'}
            accessibilityLabel={`Category: ${c.name}`}
            selected={value === c.id}
            onPress={() => onChange(value === c.id ? null : c.id)}
          />
        ))}
        {name === undefined ? (
          <Chip label="New" icon="add" accessibilityLabel="New category" selected={false} onPress={() => setName('')} />
        ) : null}
      </ChipRow>
      {name === undefined ? null : (
        <>
          <Field label="New category" value={name} onChangeText={setName} maxLength={40} autoFocus />
          <ErrorText>{error}</ErrorText>
          <View style={styles.row}>
            <Button small label="Add" accessibilityLabel="Add category" onPress={add} busy={busy} disabled={!name.trim()} />
            <Button small kind="plain" label="Cancel" onPress={() => setName(undefined)} disabled={busy} />
          </View>
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.two },
  note: { minHeight: 88, paddingTop: look === 'android' ? 26 : 12, textAlignVertical: 'top' },
  bill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  shrink: { flexShrink: 1 },
});
