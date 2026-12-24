import { Link, usePathname, type Href } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { SidebarWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Household } from '@/lib/households';
import { useSession } from '@/lib/session';
import { isOver, sortSpaces } from '@/lib/trips';

type Section = { href: Href; label: string; icon: IconName; isCurrent: (path: string) => boolean };

/**
 * The parts of a household, shared by the web's sidebar and its phone-sized tab bar.
 * A trip has no recurring bills, and nothing to shop for once it is over.
 */
export function sectionsOf(household: Household): Section[] {
  const home = `/household/${household.id}` as const;
  const isTrip = household.kind === 'trip';
  const sections: (Section | false)[] = [
    {
      href: home,
      label: 'Expenses',
      icon: 'expenses',
      isCurrent: (path) => path === home || path === `${home}/add` || path.startsWith(`${home}/expense`),
    },
    !isTrip && { href: `${home}/bills`, label: 'Bills', icon: 'bills', isCurrent: (path) => path.startsWith(`${home}/bills`) },
    !isOver(household) && {
      href: `${home}/groceries`,
      label: 'Groceries',
      icon: 'groceries',
      isCurrent: (path) => path.startsWith(`${home}/groceries`),
    },
    { href: `${home}/settle`, label: 'Settle up', icon: 'settle', isCurrent: (path) => path === `${home}/settle` },
    {
      href: `${home}/settings`,
      label: isTrip ? 'Trip' : 'Household',
      icon: isTrip ? 'travel' : 'home',
      isCurrent: (path) => path.startsWith(`${home}/settings`),
    },
  ];
  return sections.filter((s) => s !== false);
}

/** Stays on screen in a big browser window. The household you are in opens to show its parts. */
export function Sidebar() {
  const theme = useTheme();
  const path = usePathname();
  const { households } = useSession();
  const { homes, trips, past } = sortSpaces(households ?? []);
  return (
    <ScrollView
      role="navigation"
      aria-label="Main"
      style={[styles.bar, { backgroundColor: theme.card }]}
      contentContainerStyle={styles.content}>
      <ThemedText type="subtitle" style={styles.heading}>
        Household
      </ThemedText>
      <Item href="/" label="Home" icon="households" current={path === '/'} />
      <Item href="/money" label="Your money" icon="money" current={path === '/money' || path.startsWith('/money/')} />
      <Group title="Your households" />
      {homes.map((h) => (
        <Space key={h.id} household={h} path={path} />
      ))}
      <Item href="/household/new" label="New household" icon="add" current={path === '/household/new'} />
      <Group title="Trips" />
      {[...trips, ...past].map((h) => (
        <Space key={h.id} household={h} path={path} />
      ))}
      <Item href="/household/new-trip" label="New trip" icon="add" current={path === '/household/new-trip'} />
      <View style={[styles.line, { backgroundColor: theme.border }]} />
      <Item href="/household/join" label="Join with a code" icon="join" current={path === '/household/join'} />
      <Item href="/profile" label="Your profile" icon="profile" current={path === '/profile'} />
    </ScrollView>
  );
}

const Group = ({ title }: { title: string }) => (
  <ThemedText type="smallBold" themeColor="textSecondary" style={styles.group}>
    {title}
  </ThemedText>
);

/** A household or trip, open to show its parts while you are in it. */
function Space({ household, path }: { household: Household; path: string }) {
  const home = `/household/${household.id}` as const;
  const open = path === home || path.startsWith(`${home}/`);
  return (
    <View>
      <Item href={home} label={household.name} icon={household.kind === 'trip' ? 'travel' : 'home'} bold={open} />
      {open
        ? sectionsOf(household).map((s) => (
            <Item key={s.label} inside href={s.href} label={s.label} icon={s.icon} current={s.isCurrent(path)} />
          ))
        : null}
    </View>
  );
}

type ItemProps = { href: Href; label: string; icon: IconName; current?: boolean; bold?: boolean; inside?: boolean };

function Item({ href, label, icon, current, bold, inside }: ItemProps) {
  const theme = useTheme();
  const color = current ? theme.onSoft : theme.text;
  return (
    <Link href={href} dismissTo aria-current={current ? 'page' : undefined} style={styles.link}>
      <View style={[styles.item, inside && styles.inside, current && { backgroundColor: theme.soft }]}>
        <Icon name={icon} size={20} color={current ? theme.onSoft : theme.textSecondary} />
        <ThemedText numberOfLines={1} type={current || bold ? 'strong' : 'default'} style={[styles.label, { color }]}>
          {label}
        </ThemedText>
      </View>
    </Link>
  );
}

const styles = StyleSheet.create({
  bar: { width: SidebarWidth, flexGrow: 0, flexShrink: 0 },
  content: { padding: 12, paddingTop: 20, gap: Spacing.half },
  heading: { paddingHorizontal: 12, paddingBottom: Spacing.three },
  group: { paddingHorizontal: 12, paddingTop: Spacing.three, paddingBottom: Spacing.one },
  link: { display: 'flex', borderRadius: 12 },
  item: { flex: 1, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  inside: { marginLeft: 20 },
  label: { flexShrink: 1 },
  line: { height: StyleSheet.hairlineWidth, marginVertical: 12 },
});
