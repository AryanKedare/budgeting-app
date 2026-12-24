import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, View } from 'react-native';

import { CurrencyField } from '@/components/currency-field';
import { confirm } from '@/components/confirm';
import { LegalLinks } from '@/components/legal-links';
import { PushCard } from '@/components/push-card';
import { ThemedText } from '@/components/themed-text';
import { Actions, Button, Card, Chip, ChipRow, Columns, ErrorText, Field, Loading, Screen } from '@/components/ui';
import { UpdateCard } from '@/components/update-card';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import { addAccount, listOwnAccounts, removeAccount, setAccountShared, type OwnAccount } from '@/lib/expenses';
import { getProfile, updateProfile, type Profile } from '@/lib/households';
import { useSession } from '@/lib/session';
import { signOut, signOutEverywhere } from '@/lib/sign-out';

export default function ProfileScreen() {
  const wide = useWide();
  const { session } = useSession();
  const load = useCallback(async () => {
    const [profile, accounts] = await Promise.all([getProfile(), listOwnAccounts()]);
    return { profile, accounts };
  }, []);
  const { data, error, reload } = useLoader(load);
  const { run, busy, error: signOutError } = useAction();
  const everywhere = async () => {
    const ok = await confirm('Sign out everywhere?', 'You will have to sign in again on every phone and browser, this one too.', 'Sign out');
    if (ok) await run(signOutEverywhere);
  };

  return (
    <Screen narrow={!wide}>
      <ErrorText>{error}</ErrorText>
      <Columns
        main={
          data ? (
            <>
              <ProfileForm key={data.profile.id} profile={data.profile} reload={reload} />
              <Accounts accounts={data.accounts} reload={reload} />
            </>
          ) : error ? null : (
            <Loading />
          )
        }
        side={
          <>
            {Platform.OS === 'web' ? null : <PushCard />}
            <Card title="Signing in">
              <Field label="Signed in as" value={session?.user.email ?? ''} editable={false} />
              <ErrorText>{signOutError}</ErrorText>
              <Actions>
                <Button kind="secondary" label="Sign out" busy={busy} onPress={() => run(() => signOut())} />
                <Button kind="secondary" label="Change password" onPress={() => router.push('/change-password')} />
              </Actions>
              <View>
                <Button kind="plain" label="Sign out on every device" onPress={everywhere} disabled={busy} />
                <Button kind="plain" label="Delete account" onPress={() => router.push('/delete-account')} />
              </View>
            </Card>
            <UpdateCard />
          </>
        }
      />
      <LegalLinks />
    </Screen>
  );
}

function ProfileForm({ profile, reload }: { profile: Profile; reload: () => Promise<void> }) {
  const [name, setName] = useState(profile.display_name);
  const [currency, setCurrency] = useState(profile.currency);
  const { run, busy, error } = useAction();
  const changed = name.trim() !== profile.display_name || currency !== profile.currency;
  const save = () =>
    run(async () => {
      await updateProfile({ display_name: name.trim(), currency });
      await reload();
    });

  return (
    <Card title="About you">
      <Field label="Your name" hint="The people you live with see this." value={name} onChangeText={setName} maxLength={60} />
      <CurrencyField
        label="Your currency"
        hint="For your personal budget, and the starting choice for households and trips you create."
        value={currency}
        onChange={setCurrency}
      />
      <ErrorText>{error}</ErrorText>
      <Button
        label="Save changes"
        onPress={save}
        busy={busy}
        disabled={!changed || !name.trim() || !/^[A-Z]{3}$/.test(currency)}
      />
    </Card>
  );
}

function Accounts({ accounts, reload }: { accounts: OwnAccount[]; reload: () => Promise<void> }) {
  const [name, setName] = useState('');
  const { run, busy, error } = useAction();
  const change = (action: () => Promise<unknown>) =>
    run(async () => {
      await action();
      await reload();
    });
  const add = () =>
    change(async () => {
      await addAccount(name.trim());
      setName('');
    });
  const remove = async (account: OwnAccount) => {
    const ok = await confirm(`Remove ${account.name}?`, 'Past expenses keep its name.', 'Remove');
    if (ok) await change(() => removeAccount(account.id));
  };

  return (
    <Card title="Accounts you pay from">
      <ThemedText type="small" themeColor="textSecondary">
        If you share an account, the people you live with can pick it when they record something you paid for. Its name
        always shows on shared expenses you use it for. A new account is shared until you choose “Only me”.
      </ThemedText>
      {accounts.map((a) => (
        <ChipRow key={a.id} label={a.name}>
          <Chip
            label="Shared"
            accessibilityLabel={`${a.name}: shared`}
            selected={a.shared}
            disabled={busy}
            onPress={() => change(() => setAccountShared(a.id, true))}
          />
          <Chip
            label="Only me"
            accessibilityLabel={`${a.name}: only me`}
            selected={!a.shared}
            disabled={busy}
            onPress={() => change(() => setAccountShared(a.id, false))}
          />
          <Button
            small
            kind="danger"
            label="Remove"
            accessibilityLabel={`Remove ${a.name}`}
            disabled={busy}
            onPress={() => remove(a)}
          />
        </ChipRow>
      ))}
      <Field
        label="Account nickname"
        hint="For example HDFC card or Cash. Never the account number."
        value={name}
        onChangeText={setName}
        maxLength={40}
      />
      <ErrorText>{error}</ErrorText>
      <Button kind="secondary" label="Add account" onPress={add} busy={busy} disabled={!name.trim()} />
    </Card>
  );
}
