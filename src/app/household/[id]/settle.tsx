import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { AccountPicker } from '@/components/account-picker';
import { confirm } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ChipRow, ErrorText, Field, Loading, Screen } from '@/components/ui';
import { Spacing, WideLayoutWidth } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { isDate, localDate, showDate } from '@/lib/dates';
import { deleteSettlement, getMoney, listSettlements, saveSettlement, type Settlement } from '@/lib/expenses';
import { compare, formatMoney, parseAmount, suggestRepayments } from '@/lib/money';
import { useSession } from '@/lib/session';

const blank = () => ({
  id: randomUUID(),
  from: '',
  to: '',
  amount: '',
  paidOn: localDate(),
  account: null as string | null,
});

export default function SettleUp() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { households, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const wide = useWindowDimensions().width >= WideLayoutWidth;
  const load = useCallback(async () => {
    const [money, settlements] = await Promise.all([getMoney(id), listSettlements(id)]);
    return { money, settlements };
  }, [id]);
  const { data, error, reload } = useLoader(load);
  const [draft, setDraft] = useState(blank);
  const saving = useAction();
  const removing = useAction();

  if (!household || !data) return <Screen>{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;

  const { money, settlements } = data;
  const mine = money.people.find((p) => p.userId === session?.user.id)?.id;
  const isAdmin = household.role === 'admin';
  const nameOf = (person: string) =>
    person === mine ? 'You' : (money.people.find((p) => p.id === person)?.name ?? 'Someone');
  const receiver = (person: string) => (person === mine ? 'you' : nameOf(person));
  const show = (amount: string) => formatMoney(amount, household.currency);
  const people = money.people.filter((p) => p.active || compare(p.balance, '0') !== 0);
  const suggestions = suggestRepayments(money.people.map((p) => ({ person: p.id, amount: p.balance })));

  const amount = parseAmount(draft.amount);
  const allowed = isAdmin || draft.from === mine || draft.to === mine;
  const ready = draft.from && draft.to && allowed && amount && compare(amount, '0') > 0 && isDate(draft.paidOn);
  const save = () =>
    saving.run(async () => {
      await saveSettlement(id, { ...draft, amount: amount! });
      setDraft(blank());
      await reload();
    });
  const remove = async (s: Settlement) => {
    const ok = await confirm(
      'Remove this payment?',
      `${nameOf(s.from)} paid ${receiver(s.to)} ${show(s.amount)}. Balances will change back.`,
      'Remove',
    );
    if (!ok) return;
    await removing.run(async () => {
      await deleteSettlement(s.id);
      await reload();
    });
  };

  const suggested = (
    <Card title="To settle everything">
      {suggestions.length === 0 ? <ThemedText themeColor="textSecondary">Everyone is settled up.</ThemedText> : null}
      {suggestions.map((s) => (
        <View key={`${s.from}${s.to}`} style={styles.row}>
          <ThemedText style={styles.text}>
            {`${nameOf(s.from)} ${s.from === mine ? 'pay' : 'pays'} ${receiver(s.to)} ${show(s.amount)}`}
          </ThemedText>
          {isAdmin || s.from === mine || s.to === mine ? (
            <Button
              small
              kind="secondary"
              label="Fill in"
              accessibilityLabel={`Fill in: ${nameOf(s.from)} to ${receiver(s.to)}, ${show(s.amount)}`}
              onPress={() => setDraft({ ...draft, from: s.from, to: s.to, amount: s.amount, account: null })}
            />
          ) : null}
        </View>
      ))}
    </Card>
  );

  const form = (
    <Card title="Record a payment">
      <ThemedText type="small" themeColor="textSecondary">
        This only keeps a record. Pay each other however you like; the app never moves money.
      </ThemedText>
      <ChipRow label="Who paid?">
        {people.map((p) => (
          <Chip
            key={p.id}
            label={nameOf(p.id)}
            accessibilityLabel={`From ${nameOf(p.id)}`}
            selected={draft.from === p.id}
            onPress={() => setDraft({ ...draft, from: p.id, to: draft.to === p.id ? '' : draft.to, account: null })}
          />
        ))}
      </ChipRow>
      <ChipRow label="Who received it?">
        {people
          .filter((p) => p.id !== draft.from)
          .map((p) => (
            <Chip
              key={p.id}
              label={nameOf(p.id)}
              accessibilityLabel={`To ${nameOf(p.id)}`}
              selected={draft.to === p.id}
              onPress={() => setDraft({ ...draft, to: p.id })}
            />
          ))}
      </ChipRow>
      {draft.from && draft.to && !allowed ? (
        <ErrorText>You can only record payments you made or received, unless you are an admin.</ErrorText>
      ) : null}
      <Field
        label={`Amount (${household.currency})`}
        value={draft.amount}
        onChangeText={(text) => setDraft({ ...draft, amount: text })}
        error={draft.amount.trim() && !amount ? 'Type an amount like 12.50.' : undefined}
        keyboardType="decimal-pad"
        placeholder="0.00"
      />
      <DateField label="Date" value={draft.paidOn} onChange={(paidOn) => setDraft({ ...draft, paidOn })} />
      <AccountPicker
        key={draft.from}
        money={money}
        me={session?.user.id}
        payer={money.people.find((p) => p.id === draft.from)}
        account={draft.account}
        onChange={(account) => setDraft({ ...draft, account })}
        reload={reload}
      />
      <ErrorText>{saving.error}</ErrorText>
      <Button label="Save payment" onPress={save} busy={saving.busy} disabled={!ready} />
    </Card>
  );

  const history = (
    <Card title="Past payments">
      {settlements.length === 0 ? <ThemedText themeColor="textSecondary">No payments recorded yet.</ThemedText> : null}
      {settlements.map((s) => (
        <View key={s.id} style={styles.row}>
          <View style={styles.text}>
            <ThemedText>{`${nameOf(s.from)} paid ${receiver(s.to)} ${show(s.amount)}`}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {showDate(s.paid_on)}
              {s.account_name ? ` · from ${s.account_name}` : ''}
            </ThemedText>
          </View>
          {isAdmin || s.createdBy === session?.user.id ? (
            <Button
              small
              kind="danger"
              label="Remove"
              accessibilityLabel={`Remove payment of ${show(s.amount)} from ${nameOf(s.from)}`}
              disabled={removing.busy}
              onPress={() => remove(s)}
            />
          ) : null}
        </View>
      ))}
      <ErrorText>{removing.error}</ErrorText>
    </Card>
  );

  return (
    <Screen onRefresh={reload} narrow={!wide}>
      <ErrorText>{error}</ErrorText>
      <View style={wide ? styles.columns : styles.stack}>
        <View style={wide ? styles.column : styles.stack}>
          {suggested}
          {wide ? history : null}
        </View>
        <View style={wide ? styles.column : styles.stack}>{form}</View>
        {wide ? null : history}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  column: { flex: 1, gap: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  text: { flexShrink: 1 },
});
