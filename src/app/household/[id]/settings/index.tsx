import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';

import { confirm } from '@/components/confirm';
import { CurrencyField } from '@/components/currency-field';
import { NoHousehold } from '@/components/no-household';
import { Avatar } from '@/components/people';
import { ThemedText } from '@/components/themed-text';
import { TripCard } from '@/components/trip-card';
import { TripDates } from '@/components/trip-dates';
import { Actions, Badge, Button, Card, Columns, ErrorText, Field, IconTile, Loading, Row, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import {
  createInvite,
  deleteHousehold,
  getInvite,
  leaveHousehold,
  listMembers,
  removeMember,
  setMemberRole,
  updateHousehold,
  type HouseholdWithRole,
  type Invite,
  type Member,
} from '@/lib/households';
import { isDate } from '@/lib/dates';
import { getMoney, type Money } from '@/lib/expenses';
import { useHouseholdId } from '@/lib/household-id';
import { useSession } from '@/lib/session';
import { isOver } from '@/lib/trips';

export default function HouseholdSettings() {
  const id = useHouseholdId();
  const { households, reloadHouseholds, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const isAdmin = household?.role === 'admin';
  const wide = useWide();

  const load = useCallback(async () => {
    const [members, invite, money] = await Promise.all([
      listMembers(id),
      isAdmin ? getInvite(id) : null,
      getMoney(id),
      reloadHouseholds(),
    ]);
    return { members, invite, money };
  }, [id, isAdmin, reloadHouseholds]);
  const { data, error, reload } = useLoader(load);

  if (!household) return <NoHousehold reload={reload} />;
  const over = isOver(household);

  const people = data ? (
    <Members household={household} members={data.members} money={data.money} me={session?.user.id} reload={reload} />
  ) : error ? null : (
    <Loading />
  );

  return (
    <Screen onRefresh={reload} narrow={!wide}>
      <View>
        <ThemedText type="subtitle">{household.name}</ThemedText>
        <ThemedText themeColor="textSecondary">
          {`${household.currency} · ${isAdmin ? 'You are an admin' : 'You are a member'}`}
        </ThemedText>
      </View>
      <ErrorText>{error}</ErrorText>
      <Columns
        main={
          <>
            {people}
            {isAdmin && !over ? <InviteCard household={household} invite={data?.invite ?? null} reload={reload} /> : null}
          </>
        }
        side={
          <>
            <TripCard household={household} />
            {over ? null : (
              <Card list>
                <Row
                  leading={<IconTile name="other" />}
                  title="Categories"
                  subtitle="What expenses and bills are sorted into"
                  href={`/household/${id}/settings/categories`}
                />
                <Row
                  leading={<IconTile name="notifications" />}
                  title="Notifications"
                  subtitle={household.kind === 'trip' ? 'When to hear about groceries' : 'When to hear about groceries and bills'}
                  href={`/household/${id}/settings/notifications`}
                />
              </Card>
            )}
            {isAdmin ? (
              <Settings
                key={household.id}
                household={household}
                currencyLocked={data?.money.currencyLocked ?? true}
                reload={reload}
              />
            ) : null}
            {/* The key clears an old "only admin" message once the admins change. */}
            <LeaveOrDelete key={data?.members.filter((m) => m.role === 'admin').length} household={household} />
          </>
        }
      />
    </Screen>
  );
}

type Reload = { reload: () => Promise<void> };

type MembersProps = Reload & { household: HouseholdWithRole; members: Member[]; money: Money; me?: string };

function Members({ household, members, money, me, reload }: MembersProps) {
  const { run, busy, error } = useAction();
  const change = (action: () => Promise<unknown>) =>
    run(async () => {
      await action();
      await reload();
    });

  const remove = async (member: Member) => {
    const ok = await confirm(`Remove ${member.name}?`, `They will lose access to ${household.name}.`, 'Remove');
    if (ok) await change(() => removeMember(household.id, member.userId));
  };

  return (
    <Card title={`People (${members.length})`}>
      {members.map((member) => (
        <View key={member.userId} style={styles.member}>
          <View style={styles.memberName}>
            <Avatar money={money} person={money.people.find((p) => p.userId === member.userId)?.id ?? ''} />
            <ThemedText>
              {member.name}
              {member.userId === me ? ' (you)' : ''}
            </ThemedText>
            {member.role === 'admin' ? <Badge label="Admin" /> : null}
          </View>
          {household.role === 'admin' && member.userId !== me ? (
            <View style={styles.row}>
              <Button
                small
                kind="secondary"
                disabled={busy}
                label={member.role === 'admin' ? 'Make member' : 'Make admin'}
                accessibilityLabel={`Make ${member.name} ${member.role === 'admin' ? 'a member' : 'an admin'}`}
                onPress={() =>
                  change(() => setMemberRole(household.id, member.userId, member.role === 'admin' ? 'member' : 'admin'))
                }
              />
              <Button
                small
                kind="danger"
                disabled={busy}
                label="Remove"
                accessibilityLabel={`Remove ${member.name}`}
                onPress={() => remove(member)}
              />
            </View>
          ) : null}
        </View>
      ))}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function InviteCard({ household, invite, reload }: Reload & { household: HouseholdWithRole; invite: Invite | null }) {
  const { run, busy, error } = useAction();
  const [copied, setCopied] = useState<string>();
  const code = invite?.code.replace(/(.{4})(?=.)/g, '$1-');

  const create = () =>
    run(async () => {
      await createInvite(household.id);
      await reload();
    });
  const share = () =>
    run(async () => {
      if (!code) return;
      if (Platform.OS === 'web') {
        await navigator.clipboard.writeText(code);
        setCopied(code);
      } else {
        await Share.share({ message: `Join "${household.name}" in the Household app with this code: ${code}. If you are new, create your account with it.` });
      }
    });

  return (
    <Card title="Invite people">
      {invite && code ? (
        <>
          <ThemedText type="figure" selectable>
            {code}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Anyone with this code can join until {new Date(invite.expiresAt).toLocaleDateString()}, and can create an account
            with it. Creating a new code cancels this one.
          </ThemedText>
          <Actions>
            <Button
              label={Platform.OS !== 'web' ? 'Share code' : copied === code ? 'Copied' : 'Copy code'}
              onPress={share}
              disabled={busy}
            />
            <Button kind="secondary" label="Create a new code" onPress={create} busy={busy} />
          </Actions>
        </>
      ) : (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {household.kind === 'trip'
              ? 'Create a code and send it to the people you travel with.'
              : 'Create a code and send it to the people you live with.'}
          </ThemedText>
          <Button label="Create invite code" onPress={create} busy={busy} />
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function Settings({ household, currencyLocked, reload }: Reload & { household: HouseholdWithRole; currencyLocked: boolean }) {
  const { run, busy, error } = useAction();
  const [name, setName] = useState(household.name);
  const [currency, setCurrency] = useState(household.currency);
  const { starts_on, ends_on } = household;
  const [dates, setDates] = useState(starts_on && ends_on ? { starts_on, ends_on } : null);
  const moved = dates !== null && (dates.starts_on !== starts_on || dates.ends_on !== ends_on);
  const datesFine = !dates || (isDate(dates.starts_on) && isDate(dates.ends_on) && dates.ends_on >= dates.starts_on);
  const changed = name.trim() !== household.name || currency !== household.currency || moved;
  const save = () =>
    run(async () => {
      await updateHousehold(household.id, { name: name.trim(), ...(currencyLocked ? {} : { currency }), ...dates });
      await reload();
    });

  return (
    <Card title="Settings">
      <Field label="Name" value={name} onChangeText={setName} maxLength={60} />
      {dates ? <TripDates dates={dates} onChange={setDates} timezone={household.timezone} /> : null}
      <CurrencyField
        label="Shared currency"
        hint={currencyLocked ? 'Locked once expenses are recorded, because amounts are never converted.' : undefined}
        locked={currencyLocked}
        value={currency}
        onChange={setCurrency}
      />
      <ErrorText>{error}</ErrorText>
      <Button
        label="Save changes"
        onPress={save}
        busy={busy}
        disabled={!changed || !datesFine || !name.trim() || !/^[A-Z]{3}$/.test(currency)}
      />
    </Card>
  );
}

function LeaveOrDelete({ household }: { household: HouseholdWithRole }) {
  const { reloadHouseholds } = useSession();
  const { run, busy, error } = useAction();
  const what = household.kind === 'trip' ? 'trip' : 'household';

  const finish = (action: () => Promise<unknown>) =>
    run(async () => {
      await action();
      router.dismissTo('/');
      await reloadHouseholds();
    });
  const leave = async () => {
    const ok = await confirm(`Leave ${household.name}?`, 'You will need a new invite code to come back.', 'Leave');
    if (ok) await finish(() => leaveHousehold(household.id));
  };
  const remove = async () => {
    const ok = await confirm(
      `Delete ${household.name}?`,
      `This permanently deletes the ${what} and everything in it, for everyone, and takes it out of their monthly reports. It cannot be undone.`,
      'Delete',
    );
    if (ok) await finish(() => deleteHousehold(household.id));
  };

  return (
    <View style={styles.stack}>
      <ErrorText>{error}</ErrorText>
      <Actions>
        <Button kind="secondary" label={`Leave ${what}`} onPress={leave} disabled={busy} />
        {household.role === 'admin' ? (
          <Button kind="danger" label={`Delete ${what}`} onPress={remove} disabled={busy} />
        ) : null}
      </Actions>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  stack: { gap: Spacing.three },
  member: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  memberName: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two, flexShrink: 1 },
});
