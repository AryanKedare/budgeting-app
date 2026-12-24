import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { setNewPassword } from '@/lib/account';
import { signOut } from '@/lib/sign-out';
import { useSession } from '@/lib/session';

/** Where the link in the "forgot password" email leads. The link itself has already signed the person in. */
export default function NewPassword() {
  const { session, finishRecovery } = useSession();
  const [password, setPassword] = useState('');
  const { run, busy, error } = useAction();
  const ready = password.length >= 8;
  const save = () =>
    run(async () => {
      await setNewPassword(password);
      finishRecovery(); // the layout moves on to the home page
    });

  return (
    <Screen centered>
      <ThemedText type="title" role="heading">
        Choose a new password
      </ThemedText>
      <ThemedText themeColor="textSecondary">
        {`For ${session?.user.email ?? 'your account'}. Other devices will be signed out.`}
      </ThemedText>
      <Card>
        <Field
          label="New password"
          hint="At least 8 characters."
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoFocus
          autoCapitalize="none"
          autoComplete="new-password"
          onSubmitEditing={() => {
            if (ready && !busy) void save();
          }}
        />
        <ErrorText>{error}</ErrorText>
        <Button label="Save password" onPress={save} busy={busy} disabled={!ready} />
        <Button kind="plain" label="Keep my old password" onPress={() => run(() => signOut())} disabled={busy} />
      </Card>
    </Screen>
  );
}
