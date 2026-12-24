import { router } from 'expo-router';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { changePassword } from '@/lib/account';

export default function ChangePassword() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [done, setDone] = useState(false);
  const { run, busy, error } = useAction();
  const ready = current.length > 0 && next.length >= 8;
  const save = () =>
    run(async () => {
      await changePassword(current, next);
      setDone(true);
    });

  if (done) {
    return (
      <Screen>
        <Card>
          <ThemedText role="status">Your password is changed. Every other device has been signed out.</ThemedText>
          <Button kind="secondary" label="Back to your profile" onPress={() => router.dismissTo('/profile')} />
        </Card>
      </Screen>
    );
  }
  return (
    <Screen>
      <Card>
        <Field
          label="Current password"
          value={current}
          onChangeText={setCurrent}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
        />
        <Field
          label="New password"
          hint="At least 8 characters. Every other device will be signed out."
          value={next}
          onChangeText={setNext}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          onSubmitEditing={() => {
            if (ready && !busy) void save();
          }}
        />
        <ErrorText>{error}</ErrorText>
        <Button label="Change password" onPress={save} busy={busy} disabled={!ready} />
      </Card>
    </Screen>
  );
}
