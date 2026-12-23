import { useCallback, useState } from 'react';

import { CurrencyField } from '@/components/currency-field';
import { Button, Card, ErrorText, Field, Loading, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { getProfile, updateProfile, type Profile } from '@/lib/households';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export default function ProfileScreen() {
  const { session } = useSession();
  const { data, error, reload } = useLoader(useCallback(() => getProfile(), []));
  const signOut = useAction();

  return (
    <Screen>
      <ErrorText>{error}</ErrorText>
      {data ? <ProfileForm key={data.id} profile={data} reload={reload} /> : error ? null : <Loading />}
      <Card title="Account">
        <Field label="Signed in as" value={session?.user.email ?? ''} editable={false} />
        <ErrorText>{signOut.error}</ErrorText>
        <Button
          kind="secondary"
          label="Sign out"
          busy={signOut.busy}
          onPress={() =>
            signOut.run(async () => {
              // This device only, so signing out here leaves other devices alone.
              const result = await supabase.auth.signOut({ scope: 'local' });
              if (result.error) throw result.error;
            })
          }
        />
      </Card>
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
        hint="For your personal budget, and the starting choice for households you create."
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
