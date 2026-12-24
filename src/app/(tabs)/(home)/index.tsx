import { Link, router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { EntryRow } from '@/components/entry-row';
import { Headline } from '@/components/headline';
import { Icon, isIcon } from '@/components/icon';
import { BudgetMeter, MonthColumns } from '@/components/spending-charts';
import { Sheets } from '@/components/stage';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ChipRow, Columns, Empty, ErrorText, IconTile, Line, Loading, Row, Screen } from '@/components/ui';
import { UpdateCard } from '@/components/update-card';
import { heroEnd, Palettes } from '@/constants/palette';
import { look, Radius, Spacing } from '@/constants/theme';
import { useLoader } from '@/hooks/use-loader';
import { useTheme } from '@/hooks/use-theme';
import { useSidebar, useWide } from '@/hooks/use-wide';
import { findCategory, listCategories } from '@/lib/categories';
import { addMonths, localDate, showMonth } from '@/lib/dates';
import { getMoney } from '@/lib/expenses';
import { listHouseholds, type HouseholdWithRole } from '@/lib/households';
import { compare, formatMoney } from '@/lib/money';
import { balanceIn, paymentsOf, positionsOf, type Books } from '@/lib/overview';
import { getMonth } from '@/lib/personal';
import { listBills } from '@/lib/recurring';
import { flowOf, lastMonths, reportFor, type Month } from '@/lib/report';
import { daysBetween, describeDue } from '@/lib/schedule';
import { useSession } from '@/lib/session';
import { showStage, sortSpaces } from '@/lib/trips';

/** How many of each to show here. The rest is a tap away. */
const few = { payments: 3, bills: 4, entries: 6 };
/** Bills further off than this can wait. */
const soon = 14;

const plain = (amount: string) => amount.replace('-', '');

/** The month, everybody's balances and the bills of every home, asked for side by side. */
async function loadHome(thisMonth: string, me?: string) {
  const [month, spaces] = await Promise.all([getMonth(thisMonth), listHouseholds()]);
  const homes = spaces.filter((s) => s.kind === 'home');
  const [books, bills] = await Promise.all([
    Promise.all(
      spaces.map(async (s): Promise<Books> => {
        const { people } = await getMoney(s.id);
        return { id: s.id, name: s.name, currency: s.currency, me: people.find((p) => p.userId === me)?.id, people };
      }),
    ),
    Promise.all(
      homes.map(async (home) => {
        const [due, categories] = await Promise.all([listBills(home.id), listCategories(home.id)]);
        return due.map((bill) => ({ bill, home, icon: findCategory(categories, bill.category)?.icon }));
      }),
    ),
  ]);
  return { month, books, bills: bills.flat().sort((a, b) => a.bill.next_due.localeCompare(b.bill.next_due)) };
}

export default function Home() {
  const { households, householdsError, reloadHouseholds } = useSession();
  const me = useSession().session?.user.id;
  const wide = useWide();
  const sidebar = useSidebar();
  const today = localDate();
  const thisMonth = addMonths(localDate(), 0);

  const load = useCallback(() => loadHome(thisMonth, me), [thisMonth, me]);
  const { data, error, reload } = useLoader(load);
  useFocusEffect(
    useCallback(() => {
      void reloadHouseholds();
    }, [reloadHouseholds]),
  );

  const { homes, trips, past } = sortSpaces(households ?? []);
  const refresh = async () => {
    await Promise.all([reload(), reloadHouseholds()]);
  };

  const start = (
    <Card list>
      <Row href="/household/new" leading={<IconTile name="add" />} title="Create a household" subtitle="For the people you live with" />
      <Row href="/household/new-trip" leading={<IconTile name="travel" />} title="Plan a trip" subtitle="It closes after the last day" />
      <Row href="/household/join" leading={<IconTile name="join" />} title="Join with a code" subtitle="From somebody who is already in" />
    </Card>
  );

  const add = (
    <ChipRow label="Add an expense to">
      {[...homes, ...trips].map((s) => (
        <Chip
          plain
          key={s.id}
          icon={s.kind === 'trip' ? 'travel' : 'home'}
          label={s.name}
          accessibilityLabel={`Add an expense to ${s.name}`}
          selected={false}
          onPress={() => router.push(`/household/${s.id}/add`, { withAnchor: true })}
        />
      ))}
      <Chip
        plain
        icon="money"
        label="Only you"
        accessibilityLabel="Add an expense only you see"
        selected={false}
        onPress={() => router.push('/money/add', { withAnchor: true })}
      />
    </ChipRow>
  );

  const spaces = (
    <>
      <Spaces title="Your households" spaces={homes} books={data?.books} />
      <Spaces title="Trips" spaces={trips} books={data?.books} />
      <Spaces title="Past trips" spaces={past} books={data?.books} />
    </>
  );

  const bills = data?.bills.filter((b) => daysBetween(today, b.bill.next_due) <= soon) ?? [];
  const dueSoon = bills.length > 0 ? (
    <Card title="Bills to pay" list>
      {bills.slice(0, few.bills).map(({ bill, home, icon }) => (
        <Row
          key={bill.id}
          href={`/household/${home.id}/bills/${bill.id}`}
          elsewhere
          leading={<IconTile name={isIcon(icon) ? icon : 'bills'} />}
          title={bill.title}
          subtitle={`${describeDue(bill.next_due, today)} · ${home.name}`}
          value={bill.amount ? formatMoney(bill.amount, home.currency) : 'Varies'}
        />
      ))}
    </Card>
  ) : null;

  const latest = data && data.month.entries.length > 0 ? (
    <Card title={`Latest in ${showMonth(thisMonth)}`} list>
      {data.month.entries.slice(0, few.entries).map((e) => (
        <EntryRow key={e.id} entry={e} automatic={data.month.automatic?.includes(e.id)} elsewhere />
      ))}
    </Card>
  ) : null;

  const standing = data ? <Standing books={data.books} own={data.month.currency} /> : null;
  const spent = data ? <Spent month={data.month} thisMonth={thisMonth} /> : null;

  return (
    <Screen onRefresh={refresh} narrow={!wide}>
      <UpdateCard prompt />
      <ErrorText>{error ?? householdsError}</ErrorText>
      {(!households || !data) && !error && !householdsError ? <Loading /> : null}
      {households?.length === 0 ? (
        <>
          <Empty art="house" title="Start with your home">
            Create a household, or join one with a code from someone you live with.
          </Empty>
          {start}
          {spent}
        </>
      ) : households && wide ? (
        <Columns
          main={
            <>
              {standing}
              {add}
              {dueSoon}
              {latest}
            </>
          }
          side={
            <>
              {spent}
              {spaces}
              {sidebar ? null : start}
            </>
          }
        />
      ) : households ? (
        <>
          {standing}
          {add}
          {spaces}
          {dueSoon}
          {spent}
          {latest}
          {start}
        </>
      ) : null}
    </Screen>
  );
}

/** Where you stand with everybody, and what would make it even. */
function Standing({ books, own }: { books: Books[]; own: string }) {
  const theme = useTheme();
  const sidebar = useSidebar(); // a wide panel needs less of an angle
  const [main, ...others] = positionsOf(books, own);
  const payments = paymentsOf(books);
  const side = compare(main.net, '0');
  const both = compare(main.owed, '0') > 0 && compare(main.owe, '0') > 0;
  const show = (amount: string, currency: string) => formatMoney(plain(amount), currency);
  const quiet = { color: theme.onHeroQuiet };
  const strong = { color: theme.onHero };
  return (
    <Sheets radius={Radius.hero} turn={sidebar ? 1.2 : 2.2}>
      <View style={[styles.hero, { backgroundColor: theme.hero }, heroShade]}>
        <View style={styles.heroTop}>
          <Headline
            label={side === 0 ? 'Your balance' : side > 0 ? 'In all, you are owed' : 'In all, you owe'}
            figure={side === 0 && !both ? 'Settled up' : show(main.net, main.currency)}
            art={side === 0 && !both ? 'house' : 'coin'}
            color="onHero"
            quiet="onHeroQuiet"
          />
          <View style={styles.breakdown}>
            {both ? (
              <ThemedText type="small" style={[quiet, styles.figures]}>
                {`Owed to you ${show(main.owed, main.currency)} · you owe ${show(main.owe, main.currency)}`}
              </ThemedText>
            ) : null}
            {others.map((p) => (
              <ThemedText key={p.currency} type="small" style={[quiet, styles.figures]}>
                {`In ${p.currency}: ${compare(p.net, '0') > 0 ? 'you are owed' : 'you owe'} ${show(p.net, p.currency)}`}
              </ThemedText>
            ))}
          </View>
        </View>
        {payments.slice(0, few.payments).map((p) => {
          const amount = show(p.amount, p.currency);
          const words = p.pay ? `Pay ${p.person}` : `${p.person} pays you`;
          return (
            <Link key={`${p.household}${p.person}${p.pay}`} href={`/household/${p.household}/settle`} withAnchor asChild>
              <Pressable
                role="link"
                accessibilityLabel={`${words} ${amount}, ${p.householdName}. Settle up`}
                style={StyleSheet.flatten([styles.payment, { borderColor: `${theme.onHero}33` }])}>
                <View style={styles.paymentText}>
                  <ThemedText type="strong" style={strong}>
                    {words}
                  </ThemedText>
                  <ThemedText type="small" style={quiet}>
                    {p.householdName}
                  </ThemedText>
                </View>
                <ThemedText type="strong" style={[strong, styles.figures]}>
                  {amount}
                </ThemedText>
                <Icon name="chevron" size={16} color={theme.onHeroQuiet} />
              </Pressable>
            </Link>
          );
        })}
      </View>
    </Sheets>
  );
}

/** This month so far, next to the months before it. */
function Spent({ month, thisMonth }: { month: Month; thisMonth: string }) {
  const { currency } = month;
  const report = reportFor(month, currency);
  const months = lastMonths(month, currency, thisMonth, 6);
  const whole = report.budgets.find((b) => b.category === null);
  const { received, left } = flowOf(month, currency);
  const over = compare(left, '0') < 0;
  const open = (date: string) => router.push(`/money?month=${date}`);
  return (
    <Card>
      <ThemedText type="section" role="heading">
        Your spending
      </ThemedText>
      {months.some((m) => compare(m.total, '0') > 0) ? (
        <MonthColumns months={months} currency={currency} selected={thisMonth} onSelect={open} />
      ) : (
        <ThemedText themeColor="textSecondary">
          Nothing yet. Your own expenses and your part of shared bills add up here. Only you see this.
        </ThemedText>
      )}
      {whole ? <BudgetMeter budget={whole} currency={currency} /> : null}
      {compare(received, '0') > 0 ? (
        <View>
          <Line label="You received" value={formatMoney(received, currency)} />
          <Line strong label={over ? 'More out than in' : 'Left over'} value={formatMoney(plain(left), currency)} />
        </View>
      ) : null}
      <Button kind="secondary" label="Open your money" onPress={() => router.push('/money')} />
    </Card>
  );
}

function Spaces({ title, spaces, books }: { title: string; spaces: HouseholdWithRole[]; books?: Books[] }) {
  if (spaces.length === 0) return null;
  return (
    <Card title={title} list>
      {spaces.map((s) => {
        const own = books?.find((b) => b.id === s.id);
        const balance = own ? balanceIn(own) : undefined;
        const side = balance === undefined ? 0 : compare(balance, '0');
        return (
          <Row
            key={s.id}
            href={`/household/${s.id}`}
            leading={<IconTile name={s.kind === 'trip' ? 'travel' : 'home'} />}
            title={s.name}
            subtitle={s.kind === 'trip' ? showStage(s) : `${own ? own.people.length : ''} ${own?.people.length === 1 ? 'person' : 'people'}`.trim()}
            value={balance === undefined ? undefined : side === 0 ? 'Settled up' : formatMoney(plain(balance), s.currency)}
            note={side === 0 ? undefined : side > 0 ? 'you are owed' : 'you owe'}
          />
        );
      })}
    </Card>
  );
}

const heroShade = Platform.OS === 'web' && { backgroundImage: `linear-gradient(120deg, ${Palettes.web.light.hero}, ${heroEnd})` };

const styles = StyleSheet.create({
  hero: { borderRadius: Radius.hero, borderCurve: 'continuous', padding: look === 'web' ? 24 : 20, gap: Spacing.three },
  heroTop: { gap: Spacing.one },
  breakdown: { gap: 2 },
  figures: { fontVariant: ['tabular-nums'] },
  payment: { minHeight: 48, paddingTop: 14, borderTopWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  paymentText: { flex: 1 },
});
