import { useCallback, useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';

import { confirm } from '@/components/confirm';
import { ReportCard } from '@/components/report-card';
import { Meter } from '@/components/spending-charts';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ChipRow, Columns, ErrorText, Field, IconTile, Loading, Row, Screen } from '@/components/ui';
import { Tones, type Tone } from '@/constants/palette';
import { look, Radius, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import {
  cancelAppCode,
  cancelHouseholdCode,
  createAppCode,
  findPeople,
  freePlan,
  getAppOverview,
  getInvitations,
  inviteEmail,
  showBytes,
  uninviteEmail,
  type AppInvitations,
  type AppOverview,
  type Person,
} from '@/lib/admin';

/** How many people to show before asking for the rest. */
const firstFew = 10;

export default function AdminPage() {
  const wide = useWide();
  // What was searched for, which is not what is being typed.
  const [search, setSearch] = useState('');
  const load = useCallback(async () => {
    const [overview, invitations, people] = await Promise.all([getAppOverview(), getInvitations(), findPeople(search)]);
    return { overview, invitations, people, search };
  }, [search]);
  const { data, error, reload } = useLoader(load);

  if (!data) {
    return (
      <Screen narrow={!wide} onRefresh={reload}>
        {error ? <ErrorText>{error}</ErrorText> : <Loading />}
      </Screen>
    );
  }
  return (
    <Screen narrow={!wide} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <Numbers overview={data.overview} />
      <Columns
        main={
          <>
            <InviteByEmail reload={reload} />
            <Codes reload={reload} />
            <Open invitations={data.invitations} reload={reload} />
            <People key={data.search} people={data.people} search={data.search} onSearch={setSearch} />
          </>
        }
        side={
          <>
            <StorageUsed overview={data.overview} />
            <ReportCard about={{ kind: 'app' }} />
          </>
        }
      />
    </Screen>
  );
}

function Numbers({ overview }: { overview: AppOverview }) {
  const numbers: { value: number; label: string; tone: Tone }[] = [
    { value: overview.people, label: overview.people === 1 ? 'person' : 'people', tone: 'sky' },
    { value: overview.active, label: 'active in the last 30 days', tone: 'mint' },
    { value: overview.new, label: 'joined in the last 30 days', tone: 'sun' },
    { value: overview.households, label: overview.households === 1 ? 'household' : 'households', tone: 'lilac' },
    { value: overview.trips, label: overview.trips === 1 ? 'trip' : 'trips', tone: 'coral' },
  ];
  return (
    <View style={styles.numbers}>
      {numbers.map(({ value, label, tone }) => (
        <View key={tone} accessible accessibilityLabel={`${value} ${label}`} style={[styles.number, { backgroundColor: Tones[look][tone] }]}>
          <ThemedText type="figure">{String(value)}</ThemedText>
          <ThemedText type="small">{label}</ThemedText>
        </View>
      ))}
    </View>
  );
}

function StorageUsed({ overview }: { overview: AppOverview }) {
  const { database_bytes, file_bytes, files } = overview;
  return (
    <Card title="Storage in Supabase">
      <Meter
        label="Database"
        value={showBytes(database_bytes)}
        note="The free plan includes 500 MB"
        part={database_bytes / freePlan.database}
        over={database_bytes > freePlan.database}
      />
      <Meter
        label={files === 1 ? 'Bills (1 file)' : `Bills (${files} files)`}
        value={showBytes(file_bytes)}
        note="The free plan includes 1 GB"
        part={file_bytes / freePlan.files}
        over={file_bytes > freePlan.files}
      />
    </Card>
  );
}

type Reload = { reload: () => Promise<void> };

function InviteByEmail({ reload }: Reload) {
  const [email, setEmail] = useState('');
  const [invited, setInvited] = useState<string>();
  const { run, busy, error } = useAction();
  const invite = () =>
    run(async () => {
      setInvited(undefined);
      await inviteEmail(email);
      setInvited(email.trim());
      setEmail('');
      await reload();
    });
  return (
    <Card title="Invite by email address">
      <Field
        label="Email address"
        hint="They can create an account with this address, without a code. No email is sent, so tell them yourself."
        value={email}
        onChangeText={setEmail}
        onSubmitEditing={() => (email.trim() ? invite() : undefined)}
        inputMode="email"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
      />
      <ErrorText>{error}</ErrorText>
      {invited ? <ThemedText aria-live="polite">{`${invited} can now create an account.`}</ThemedText> : null}
      <Button label="Invite" onPress={invite} busy={busy} disabled={!email.trim()} />
    </Card>
  );
}

function Codes({ reload }: Reload) {
  const [people, setPeople] = useState(1);
  const { run, busy, error } = useAction();
  const create = () =>
    run(async () => {
      await createAppCode(people);
      await reload();
    });
  return (
    <Card title="Invite with a code">
      <ThemedText type="small" themeColor="textSecondary">
        For people who will start a household of their own. It works for 7 days. To let somebody into a household, use the
        code of that household instead.
      </ThemedText>
      <ChipRow label="How many people can use it">
        {[1, 5, 10, 25].map((n) => (
          <Chip key={n} label={String(n)} selected={n === people} onPress={() => setPeople(n)} />
        ))}
      </ChipRow>
      <ErrorText>{error}</ErrorText>
      <Button kind="secondary" label="Create code" onPress={create} busy={busy} />
    </Card>
  );
}

const day = (moment: string) => new Date(moment).toLocaleDateString();

/** Everything that lets somebody in right now, each with a way to take it back. */
function Open({ invitations, reload }: Reload & { invitations: AppInvitations }) {
  const { run, busy, error } = useAction();
  const [copied, setCopied] = useState<string>();
  const { emails, codes, households } = invitations;
  if (emails.length + codes.length + households.length === 0) return null;

  const cancel = async (title: string, action: () => Promise<unknown>) => {
    if (!(await confirm(title, 'Nobody can sign up with it any more. Accounts already made stay.', 'Cancel invitation'))) return;
    await run(async () => {
      await action();
      await reload();
    });
  };
  const share = (code: string) =>
    run(async () => {
      if (Platform.OS === 'web') {
        await navigator.clipboard.writeText(code);
        setCopied(code);
      } else {
        await Share.share({ message: `Create your account in the Household app with this code: ${code}` });
      }
    });

  return (
    <Card title="Open invitations">
      {codes.map(({ code, uses_left, expires_at }) => {
        const shown = code.replace(/(.{4})(?=.)/g, '$1-');
        return (
          <Invitation key={code} title={shown} about={`${uses_left === 1 ? '1 more person' : `${uses_left} more people`}, until ${day(expires_at)}`}>
            <Button
              small
              kind="secondary"
              label={Platform.OS !== 'web' ? 'Share' : copied === shown ? 'Copied' : 'Copy'}
              accessibilityLabel={`${Platform.OS === 'web' ? 'Copy' : 'Share'} code ${shown}`}
              disabled={busy}
              onPress={() => share(shown)}
            />
            <Cancel what={`code ${shown}`} busy={busy} onPress={() => cancel(`Cancel code ${shown}?`, () => cancelAppCode(code))} />
          </Invitation>
        );
      })}
      {emails.map(({ email, invited_at }) => (
        <Invitation key={email} title={email} about={`Invited ${day(invited_at)}`}>
          <Cancel what={email} busy={busy} onPress={() => cancel(`Cancel the invitation for ${email}?`, () => uninviteEmail(email))} />
        </Invitation>
      ))}
      {households.map(({ id, name, expires_at }) => (
        <Invitation key={id} title={name} about={`Has a code of its own, until ${day(expires_at)}`}>
          <Cancel what={`the code of ${name}`} busy={busy} onPress={() => cancel(`Cancel the code of ${name}?`, () => cancelHouseholdCode(id))} />
        </Invitation>
      ))}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function Invitation({ title, about, children }: { title: string; about: string; children: React.ReactNode }) {
  return (
    <View style={styles.invitation}>
      <View style={styles.invitationText}>
        <ThemedText type="strong" selectable>
          {title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {about}
        </ThemedText>
      </View>
      <View style={styles.buttons}>{children}</View>
    </View>
  );
}

const Cancel = ({ what, busy, onPress }: { what: string; busy: boolean; onPress: () => void }) => (
  <Button small kind="danger" label="Cancel" accessibilityLabel={`Cancel ${what}`} disabled={busy} onPress={onPress} />
);

function People({ people, search, onSearch }: { people: Person[]; search: string; onSearch: (search: string) => void }) {
  const [text, setText] = useState(search);
  const [all, setAll] = useState(false);
  const shown = all ? people : people.slice(0, firstFew);
  return (
    <>
      <Card title="People">
        <Field
          label="Find by name or email address"
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => onSearch(text.trim())}
          onBlur={() => onSearch(text.trim())}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
        />
        {people.length === 0 ? <ThemedText themeColor="textSecondary">Nobody matches that.</ThemedText> : null}
      </Card>
      {shown.length > 0 ? (
        <Card list>
          {shown.map((p) => (
            <Row
              key={p.id}
              leading={<IconTile name="profile" />}
              title={p.name}
              subtitle={p.email ?? undefined}
              note={p.app_admin ? 'App admin' : p.confirmed ? undefined : 'Not confirmed'}
              href={`/admin/${p.id}`}
            />
          ))}
        </Card>
      ) : null}
      {shown.length < people.length ? (
        <Button kind="secondary" label={people.length === 100 ? 'Show the newest 100' : `Show all ${people.length}`} onPress={() => setAll(true)} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  numbers: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  number: { flexGrow: 1, flexBasis: 140, padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.half },
  invitation: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  invitationText: { flexShrink: 1 },
  buttons: { flexDirection: 'row', gap: Spacing.two },
});
