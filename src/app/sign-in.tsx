import { getLocales } from 'expo-localization';
import { Link, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Checkbox } from '@/components/checkbox';
import { Art, type ArtName } from '@/components/household-art';
import { LegalLinks } from '@/components/legal-links';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Screen } from '@/components/ui';
import { legalDate, minimumAge } from '@/constants/business';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import { sendPasswordLink } from '@/lib/account';
import { idleMinutes } from '@/lib/idle';
import { useSession } from '@/lib/session';
import { rememberSignIn, type Ended } from '@/lib/sign-out';
import { supabase } from '@/lib/supabase';

type Mode = 'sign-in' | 'create' | 'forgot';
const words: Record<Mode, { title: string; button: string; art: ArtName }> = {
  'sign-in': { title: 'Sign in', button: 'Sign in', art: 'house' },
  create: { title: 'Create your account', button: 'Create account', art: 'loaf' },
  forgot: { title: 'Forgot your password?', button: 'Email me a link', art: 'key' },
};

/** Why somebody finds themselves here. */
const reasons: Record<Ended, string> = {
  out: 'You are signed out.',
  idle: `You were signed out because this browser was not used for ${idleMinutes} minutes.`,
  elsewhere: 'You were signed out here, from another device or because the password changed. Sign in again.',
  deleted: 'Your account is deleted.',
  confirmed: 'Your email address is confirmed. Sign in with your password.',
  expired: 'That link no longer works: it has expired or was already used. Sign in, or ask for a new password.',
};

export default function SignIn() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ ended?: string; new?: string }>();
  const ended = useSession().ended ?? params.ended;
  const [stay, setStay] = useState(false);
  const [mode, setMode] = useState<Mode>(params.new ? 'create' : 'sign-in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [oldEnough, setOldEnough] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [notice, setNotice] = useState<string | undefined>(ended && ended in reasons ? reasons[ended as Ended] : undefined);
  const { run, busy, error } = useAction();
  const creating = mode === 'create';
  const forgot = mode === 'forgot';

  const submit = () =>
    run(async () => {
      setNotice(undefined);
      if (forgot) {
        await sendPasswordLink(email.trim());
        setMode('sign-in');
        setNotice(
          `If ${email.trim()} has an account here, an email is on its way. Its link opens Household in your browser. Choose a new password there, then sign in.`,
        );
        return;
      }
      const credentials = { email: email.trim(), password };
      if (!creating) {
        rememberSignIn(stay); // first, as signing in starts the clock
        const result = await supabase.auth.signInWithPassword(credentials);
        if (result.error) throw result.error;
        return; // the layout switches screens when the session changes
      }
      const result = await supabase.auth.signUp({
        ...credentials,
        options: {
          // `terms`: which version was agreed to, along with being old enough.
          data: { display_name: name.trim(), currency: getLocales()[0]?.currencyCode ?? undefined, terms: legalDate },
        },
      });
      if (result.error) throw result.error;
      if (!result.data.session) {
        setMode('sign-in');
        setPassword('');
        setNotice('Check your email and open the link to confirm your address. Then sign in here.');
      }
    });

  const ready = email.includes('@') && (forgot || password.length >= (creating ? 8 : 1)) && (!creating || (name.trim() && oldEnough && agreed));
  const submitIfReady = () => {
    if (ready && !busy) void submit();
  };

  return (
      <Screen centered>
        <View style={styles.heading}>
          <ThemedText type="title" role="heading" style={styles.title}>
            {words[mode].title}
          </ThemedText>
          <Art name={words[mode].art} size={72} />
        </View>
        {notice ? <ThemedText role="status">{notice}</ThemedText> : null}
        <Card>
          {creating ? (
            <Field label="Your name" value={name} onChangeText={setName} maxLength={60} autoComplete="name" />
          ) : null}
          <Field
            label="Email"
            hint={forgot ? 'We send a link there for choosing a new password.' : undefined}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            keyboardType="email-address"
            onSubmitEditing={forgot ? submitIfReady : undefined}
          />
          {forgot ? null : (
            <Field
              label="Password"
              hint={creating ? 'At least 8 characters.' : undefined}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete={creating ? 'new-password' : 'current-password'}
              onSubmitEditing={submitIfReady}
            />
          )}
          {creating ? (
            <View>
              <Checkbox label={`I am ${minimumAge} or older`} checked={oldEnough} onChange={setOldEnough}>
                <ThemedText type="small">{`I am ${minimumAge} or older.`}</ThemedText>
              </Checkbox>
              <Checkbox label="I agree to the terms of use" checked={agreed} onChange={setAgreed}>
                <ThemedText type="small">
                  I agree to the{' '}
                  <Link href="/legal/terms" style={[styles.link, { color: theme.accent }]}>
                    terms of use
                  </Link>
                  . The{' '}
                  <Link href="/legal/privacy" style={[styles.link, { color: theme.accent }]}>
                    privacy policy
                  </Link>{' '}
                  says how my data is used.
                </ThemedText>
              </Checkbox>
            </View>
          ) : null}
          {mode === 'sign-in' && Platform.OS === 'web' ? (
            <Checkbox label="Stay signed in on this device" checked={stay} onChange={setStay}>
              <ThemedText type="small">Stay signed in on this device</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {`Only on your own. Otherwise you are signed out after ${idleMinutes} minutes without use.`}
              </ThemedText>
            </Checkbox>
          ) : null}
          <ErrorText>{error}</ErrorText>
          <Button label={words[mode].button} onPress={submit} busy={busy} disabled={!ready} />
          {mode === 'sign-in' ? (
            <>
              <Button kind="plain" label="Forgot your password?" onPress={() => setMode('forgot')} disabled={busy} />
              <Button kind="plain" label="Create an account" onPress={() => setMode('create')} disabled={busy} />
            </>
          ) : (
            <Button
              kind="plain"
              label={creating ? 'I already have an account' : 'Back to sign in'}
              onPress={() => setMode('sign-in')}
              disabled={busy}
            />
          )}
        </Card>
        <LegalLinks />
      </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1 },
  link: { textDecorationLine: 'underline' },
});
