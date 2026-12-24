import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Loading, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { accountEnding, deleteAccount } from '@/lib/account';

export default function DeleteAccount() {
  const { data: ending, error: loadError, reload } = useLoader(accountEnding);
  const [password, setPassword] = useState('');
  const { run, busy, error } = useAction();
  // The layout switches screens once nobody is signed in.
  const remove = () => run(() => deleteAccount(password));

  if (!ending) {
    return <Screen onRefresh={reload}>{loadError ? <ErrorText>{loadError}</ErrorText> : <Loading />}</Screen>;
  }
  return (
    <Screen>
      <Card title="What is deleted">
        <ThemedText>Your login, your own expenses and budgets, and the bills attached to them.</ThemedText>
        {ending.deleted.length > 0 ? (
          <ThemedText>{`Everything in ${ending.deleted.join(', ')}, because nobody else is in there.`}</ThemedText>
        ) : null}
      </Card>
      <Card title="What stays">
        <ThemedText>
          Expenses you shared, with your name and the account you paid from, so that everybody else’s balance stays right.
          If money is still owed, settle up first. To leave a different name behind, change it in your profile first.
        </ThemedText>
        {ending.handed_over.map(({ name, to }, i) => (
          <ThemedText key={i}>{`${to} becomes the admin of ${name}.`}</ThemedText>
        ))}
      </Card>
      <Card>
        <Field
          label="Your password"
          hint="To make sure it is you. This cannot be undone."
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
        />
        <ErrorText>{error}</ErrorText>
        <Button kind="danger" label="Delete my account" onPress={remove} busy={busy} disabled={!password} />
      </Card>
    </Screen>
  );
}
