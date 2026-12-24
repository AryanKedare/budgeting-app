import { getLocales } from 'expo-localization';
import { Link, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Cast, usePointer, type Mood } from '@/components/cast';
import { Checkbox } from '@/components/checkbox';
import { LegalLinks } from '@/components/legal-links';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Screen } from '@/components/ui';
import { UpdateCard } from '@/components/update-card';
import { legalDate, minimumAge } from '@/constants/business';
import { look, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import { useSidebar } from '@/hooks/use-wide';
import { sendPasswordLink } from '@/lib/account';
import { idleMinutes } from '@/lib/idle';
import { useSession } from '@/lib/session';
import { rememberSignIn, type Ended } from '@/lib/sign-out';
import { supabase } from '@/lib/supabase';

type Mode = 'sign-in' | 'create' | 'forgot';
const words: Record<Mode, { title: string; button: string }> = {
  'sign-in': { title: 'Welcome back', button: 'Sign in' },
  create: { title: 'Create your account', button: 'Create account' },
  forgot: { title: 'Forgot your password?', button: 'Email me a link' },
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
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [oldEnough, setOldEnough] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [notice, setNotice] = useState<string | undefined>(ended && ended in reasons ? reasons[ended as Ended] : undefined);
  const { run, busy, error } = useAction();
  const [shown, setShown] = useState(false);
  const [typingIn, setTypingIn] = useState<'email' | 'password'>();
  const [calmed, setCalmed] = useState(false); // after an error, by typing again
  const { pointer, touches } = usePointer();
  const wide = useSidebar(); // not beside a sidebar here, but as wide a window
  const { width } = useWindowDimensions();
  const creating = mode === 'create';
  const forgot = mode === 'forgot';

  // They never get to know what is typed, only where and how far.
  const mood: Mood = busy
    ? 'glad'
    : error && !calmed
      ? 'shocked'
      : shown && password && !forgot
        ? 'away'
        : typingIn === 'password'
          ? 'shut'
          : typingIn === 'email'
            ? 'reading'
            : 'calm';
  const room = Math.min(width, MaxContentWidth) - 2 * Spacing.three;
  const cast = <Cast mood={mood} typed={Math.min(1, email.length / 28)} wide={wide} width={wide ? room / 2 : Math.min(room, 480)} pointer={pointer} />;

  const change = (next: Mode) => {
    setMode(next);
    setShown(false);
    setCalmed(true);
  };
  const typing = (set: (text: string) => void) => (text: string) => {
    set(text);
    setCalmed(true);
  };

  const submit = () => {
    setCalmed(false);
    setShown(false);
    return run(async () => {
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
          // The database refuses anybody without an invitation, and adds them to the household the code is for.
          // `terms`: which version was agreed to, along with being old enough.
          data: {
            invite_code: code.trim() || undefined,
            display_name: name.trim(),
            currency: getLocales()[0]?.currencyCode ?? undefined,
            terms: legalDate,
          },
        },
      });
      if (result.error) throw result.error;
      if (!result.data.session) {
        setMode('sign-in');
        setPassword('');
        setNotice('Check your email and open the link to confirm your address. Then sign in here.');
      }
    });
  };

  const ready = email.includes('@') && (forgot || password.length >= (creating ? 8 : 1)) && (!creating || (name.trim() && oldEnough && agreed));
  const submitIfReady = () => {
    if (ready && !busy) void submit();
  };

  const heading = (
    <View style={styles.heading}>
      <ThemedText type="title" role="heading" style={centred && styles.centred}>
        {mode === 'sign-in' && ended ? 'Sign in' : words[mode].title}
      </ThemedText>
      {notice ? (
        <ThemedText role="status" style={centred && styles.centred}>
          {notice}
        </ThemedText>
      ) : null}
    </View>
  );
  const form = (
    <>
      {creating ? (
        <>
          <Field
            label="Invite code"
            hint="Household is by invitation. Ask an admin of the household you are joining. If your email address was invited, leave this empty."
            value={code}
            onChangeText={typing(setCode)}
            placeholder="A1B2-C3D4-E5F6"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect={false}
          />
          <Field label="Your name" value={name} onChangeText={setName} maxLength={60} autoComplete="name" />
        </>
      ) : null}
      <Field
        label="Email"
        hint={forgot ? 'We send a link there for choosing a new password.' : undefined}
        value={email}
        onChangeText={typing(setEmail)}
        onFocus={() => setTypingIn('email')}
        onBlur={() => setTypingIn(undefined)}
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
          onChangeText={typing(setPassword)}
          reveal={{ shown, onChange: setShown }}
          onFocus={() => setTypingIn('password')}
          onBlur={() => setTypingIn(undefined)}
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
          <Button kind="plain" label="Forgot your password?" onPress={() => change('forgot')} disabled={busy} />
          <Button kind="plain" label="Create an account" onPress={() => change('create')} disabled={busy} />
        </>
      ) : (
        <Button
          kind="plain"
          label={creating ? 'I already have an account' : 'Back to sign in'}
          onPress={() => change('sign-in')}
          disabled={busy}
        />
      )}
    </>
  );

  if (wide) {
    return (
      <Screen centered narrow={false}>
        <View style={[styles.panel, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={styles.half}>{cast}</View>
          <View style={[styles.half, styles.side]}>
            <View style={styles.form}>
              {heading}
              {form}
            </View>
          </View>
        </View>
        <LegalLinks />
      </Screen>
    );
  }
  return (
    <Screen centered>
      <View {...touches} style={styles.stack}>
        <UpdateCard prompt />
        {look === 'ios' ? heading : cast}
        {look === 'ios' ? null : heading}
        <View>
          {look === 'ios' ? cast : null}
          <Card>{form}</Card>
        </View>
        <LegalLinks />
      </View>
    </Screen>
  );
}

/** Apple centres the words above a form like this one. */
const centred = look === 'ios';

const styles = StyleSheet.create({
  heading: { gap: Spacing.two },
  centred: { textAlign: 'center' },
  stack: { gap: Spacing.four },
  panel: { flexDirection: 'row', borderRadius: Radius.hero, borderWidth: 1, overflow: 'hidden' },
  half: { flex: 1 },
  side: { justifyContent: 'center', alignItems: 'center', padding: Spacing.five },
  form: { width: '100%', maxWidth: 400, gap: Spacing.three },
  link: { textDecorationLine: 'underline' },
});
