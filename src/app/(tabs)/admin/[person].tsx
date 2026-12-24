import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { confirm } from '@/components/confirm';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Line, Loading, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { sendPasswordLink } from '@/lib/account';
import { deletePerson, getPerson, type PersonDetail } from '@/lib/admin';

const day = (moment: string | null) => (moment ? new Date(moment).toLocaleDateString() : 'Never');

export default function PersonPage() {
  const { person } = useLocalSearchParams<{ person: string }>();
  const load = useCallback(() => getPerson(person), [person]);
  const { data, error, reload } = useLoader(load);
  if (!data) return <Screen onRefresh={reload}>{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;
  return (
    <Screen onRefresh={reload}>
      <Card title={data.name}>
        <Line label="Email address" value={data.email ?? 'None'} />
        <Line label="Address confirmed" value={data.confirmed ? 'Yes' : 'Not yet'} />
        <Line label="Joined" value={day(data.joined)} />
        <Line label="Last used the app" value={day(data.last_used)} />
        <Line label="Households and trips" value={String(data.households)} />
      </Card>
      <Password email={data.email} />
      <Delete person={data} />
    </Screen>
  );
}

function Password({ email }: { email: string | null }) {
  const [sent, setSent] = useState(false);
  const { run, busy, error } = useAction();
  if (!email) return null;
  const send = () =>
    run(async () => {
      await sendPasswordLink(email);
      setSent(true);
    });
  return (
    <Card title="Password">
      <ThemedText>Sends them an email with a link to choose a new password. You never see it, and the old one works until then.</ThemedText>
      <ErrorText>{error}</ErrorText>
      {sent ? <ThemedText aria-live="polite">{`Sent to ${email}.`}</ThemedText> : null}
      <Button kind="secondary" label={sent ? 'Send another link' : 'Send a reset link'} onPress={send} busy={busy} />
    </Card>
  );
}

const count = (n: number) => (n === 1 ? '1 household or trip' : `${n} households or trips`);

function Delete({ person }: { person: PersonDetail }) {
  const { run, busy, error } = useAction();
  if (person.app_admin) {
    return (
      <Card title="Delete account">
        <ThemedText themeColor="textSecondary">An app admin cannot be deleted here. To delete your own account, go to your profile.</ThemedText>
      </Card>
    );
  }
  const remove = async () => {
    const ok = await confirm(`Delete ${person.name}’s account?`, `${person.email ?? 'Their account'} and what only they can see is deleted for good. This cannot be undone.`, 'Delete account');
    if (!ok) return;
    await run(async () => {
      await deletePerson(person.id);
      router.dismissTo('/admin');
    });
  };
  return (
    <Card title="Delete account">
      <ThemedText>Deletes their login, their own expenses, income and budgets, and the bills attached to them.</ThemedText>
      {person.alone_in > 0 ? (
        <ThemedText>{`${count(person.alone_in)} with nobody else in it is deleted too, with everything in it.`}</ThemedText>
      ) : null}
      {person.hands_over > 0 ? <ThemedText>{`Somebody else becomes the admin of ${count(person.hands_over)}.`}</ThemedText> : null}
      <ThemedText>Expenses they shared stay for the others, so that nobody’s balance changes.</ThemedText>
      <ErrorText>{error}</ErrorText>
      <Button kind="danger" label="Delete account" onPress={remove} busy={busy} />
    </Card>
  );
}
