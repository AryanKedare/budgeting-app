import { getLocales } from 'expo-localization';
import { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

export default function SignIn() {
  const theme = useTheme();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState<string>();
  const { run, busy, error } = useAction();

  const submit = () =>
    run(async () => {
      setNotice(undefined);
      const credentials = { email: email.trim(), password };
      if (!creating) {
        const result = await supabase.auth.signInWithPassword(credentials);
        if (result.error) throw result.error;
        return; // the layout switches screens when the session changes
      }
      const result = await supabase.auth.signUp({
        ...credentials,
        options: { data: { display_name: name.trim(), currency: getLocales()[0]?.currencyCode ?? undefined } },
      });
      if (result.error) throw result.error;
      if (!result.data.session) {
        setCreating(false);
        setNotice('Check your email and open the link to confirm your address. Then sign in here.');
      }
    });

  const ready = email.includes('@') && password.length >= (creating ? 8 : 1) && (!creating || name.trim());

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <Screen centered>
        <ThemedText type="title" role="heading">
          {creating ? 'Create your account' : 'Sign in'}
        </ThemedText>
        {notice ? <ThemedText role="status">{notice}</ThemedText> : null}
        <Card>
          {creating ? (
            <Field label="Your name" value={name} onChangeText={setName} maxLength={60} autoComplete="name" />
          ) : null}
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            keyboardType="email-address"
          />
          <Field
            label="Password"
            hint={creating ? 'At least 8 characters.' : undefined}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete={creating ? 'new-password' : 'current-password'}
            onSubmitEditing={() => {
              if (ready && !busy) void submit();
            }}
          />
          <ErrorText>{error}</ErrorText>
          <Button label={creating ? 'Create account' : 'Sign in'} onPress={submit} busy={busy} disabled={!ready} />
          <Button
            kind="plain"
            label={creating ? 'I already have an account' : 'Create an account'}
            onPress={() => setCreating(!creating)}
            disabled={busy}
          />
        </Card>
      </Screen>
    </SafeAreaView>
  );
}
