import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Chip, ChipRow, ErrorText, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { addAccount, type Money, type Person } from '@/lib/expenses';

type Props = {
  money: Pick<Money, 'accounts'>;
  payer?: Pick<Person, 'userId' | 'name'>;
  /** The signed-in user, who can add accounts of their own here. */
  me?: string;
  account: string | null;
  /** Instead of "You paid from", for money that came in. */
  label?: string;
  /** Name kept on an expense whose account has since been removed. */
  keptName?: string | null;
  onChange: (account: string | null) => void;
  reload: () => Promise<void>;
};

/** "Paid from": which of the payer's accounts the money came out of. Optional. */
export function AccountPicker({ money, payer, me, account, label, keptName, onChange, reload }: Props) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const { run, busy, error } = useAction();
  if (!payer) return null;

  const accounts = money.accounts.filter((a) => a.ownerId === payer.userId);
  const isMe = payer.userId === me;
  // Chosen by the owner but not shared with this person: show it, so it is not lost by accident.
  const hidden = account && !accounts.some((a) => a.id === account);
  if (accounts.length === 0 && !isMe && !hidden && !keptName) return null;

  const words = label ?? `${isMe ? 'You' : payer.name} paid from`;
  const spoken = label ?? 'Paid from';
  const add = () =>
    run(async () => {
      const created = await addAccount(name.trim());
      await reload();
      onChange(created.id);
      setName('');
      setAdding(false);
    });

  return (
    <View style={styles.wrap}>
      <ChipRow label={`${words} (optional)`}>
        <Chip
          label={!account && keptName ? keptName : 'Not set'}
          accessibilityLabel={!account && keptName ? `${spoken} ${keptName}` : 'Account not set'}
          selected={!account}
          onPress={() => {
            if (account) onChange(null);
          }}
        />
        {hidden ? <Chip label={keptName ?? 'Private account'} selected onPress={() => {}} /> : null}
        {accounts.map((a) => (
          <Chip
            key={a.id}
            label={a.name}
            accessibilityLabel={`${spoken} ${a.name}`}
            selected={account === a.id}
            onPress={() => onChange(a.id)}
          />
        ))}
        {isMe && !adding ? <Chip label="New account" icon="add" selected={false} onPress={() => setAdding(true)} /> : null}
      </ChipRow>
      {adding ? (
        <>
          <Field
            label="Account nickname"
            hint="For example HDFC card or Cash. Never the account number."
            value={name}
            onChangeText={setName}
            maxLength={40}
          />
          <ErrorText>{error}</ErrorText>
          <View style={styles.row}>
            <Button small label="Add account" onPress={add} busy={busy} disabled={!name.trim()} />
            <Button small kind="plain" label="Cancel" onPress={() => setAdding(false)} disabled={busy} />
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
});
