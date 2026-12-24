import { Link, usePathname, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { ErrorText } from '@/components/ui';
import { Radius, SidebarWidth, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import { isAppAdmin } from '@/lib/admin';
import type { Household } from '@/lib/households';
import { useSession } from '@/lib/session';
import { signOut } from '@/lib/sign-out';
import { isOver, sortSpaces } from '@/lib/trips';

export type Section = { href: Href; label: string; icon: IconName; isCurrent: (path: string) => boolean };

const adminSection: Section = { href: '/admin', label: 'Admin', icon: 'admin', isCurrent: (path) => path === '/admin' || path.startsWith('/admin/') };

/** The parts of the app outside a household. The last one is only for whoever runs it. */
export const mainSections = (appAdmin: boolean): Section[] => [
  { href: '/', label: 'Home', icon: 'households', isCurrent: (path) => path === '/' },
  { href: '/money', label: 'Your money', icon: 'money', isCurrent: (path) => path === '/money' || path.startsWith('/money/') },
  {
    href: '/profile',
    label: 'Profile',
    icon: 'profile',
    isCurrent: (path) => ['/profile', '/change-password', '/delete-account'].includes(path),
  },
  ...(appAdmin ? [adminSection] : []),
];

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
  const { households, session } = useSession();
  const { homes, trips, past } = sortSpaces(households ?? []);
  const { run, busy, error } = useAction();
  return (
    <View role="navigation" aria-label="Main" style={[styles.bar, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={styles.brand}>
        <View style={[styles.mark, { backgroundColor: theme.hero }]}>
          <Icon name="home" size={18} color={theme.onHero} />
        </View>
        <ThemedText type="subtitle">Household</ThemedText>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Item href="/" label="Home" icon="households" current={path === '/'} />
        <Item href="/money" label="Your money" icon="money" current={path === '/money' || path.startsWith('/money/')} />
        {isAppAdmin(session) ? <Item href="/admin" label="Admin" icon="admin" current={adminSection.isCurrent(path)} /> : null}
        <Group title="Your households" href="/household/new" add="New household" />
        {homes.map((h) => (
          <Space key={h.id} household={h} path={path} />
        ))}
        <Group title="Trips" href="/household/new-trip" add="New trip" />
        {[...trips, ...past].map((h) => (
          <Space key={h.id} household={h} path={path} />
        ))}
        <View style={styles.space} />
        <Item href="/household/join" label="Join with a code" icon="join" current={path === '/household/join'} />
      </ScrollView>
      <View style={[styles.foot, { borderColor: theme.border }]}>
        <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1} style={styles.email}>
          {session?.user.email}
        </ThemedText>
        <Item href="/profile" label="Your profile" icon="profile" current={path === '/profile' || path === '/change-password'} />
        <Pressable role="button" disabled={busy} onPress={() => run(() => signOut())} style={styles.link}>
          <ItemContent label="Sign out" icon="signOut" />
        </Pressable>
        <ErrorText>{error}</ErrorText>
      </View>
    </View>
  );
}

/** The name of a part of the list, with a button to add to it. */
function Group({ title, href, add }: { title: string; href: Href; add: string }) {
  const theme = useTheme();
  return (
    <View style={styles.group}>
      <ThemedText type="caption" themeColor="textSecondary" style={styles.groupName}>
        {title}
      </ThemedText>
      <Link href={href} dismissTo aria-label={add} style={styles.link}>
        <View style={styles.add}>
          <Icon name="add" size={18} color={theme.textSecondary} />
        </View>
      </Link>
    </View>
  );
}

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

function Item({ href, ...item }: ItemProps) {
  return (
    <Link href={href} dismissTo aria-current={item.current ? 'page' : undefined} style={styles.link}>
      <ItemContent {...item} />
    </Link>
  );
}

function ItemContent({ label, icon, current, bold, inside }: Omit<ItemProps, 'href'>) {
  const theme = useTheme();
  const [hovered, setHovered] = useState(false);
  const color = current ? theme.onSoft : theme.text;
  return (
    <View
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={[styles.item, inside && styles.inside, (current || hovered) && { backgroundColor: current ? theme.soft : theme.field }]}>
      <Icon name={icon} size={20} color={current ? theme.onSoft : theme.textSecondary} />
      <ThemedText numberOfLines={1} type={current || bold ? 'strong' : 'default'} style={[styles.label, { color }]}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { width: SidebarWidth, flexShrink: 0, borderRightWidth: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingTop: 24, paddingBottom: Spacing.three },
  mark: { width: 32, height: 32, borderRadius: Radius.tile, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 12, paddingBottom: Spacing.three, gap: Spacing.half },
  group: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 12, paddingTop: Spacing.three },
  groupName: { fontWeight: 600 },
  add: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  link: { display: 'flex', borderRadius: Radius.button },
  item: { flex: 1, minHeight: 38, paddingHorizontal: 12, borderRadius: Radius.button, flexDirection: 'row', alignItems: 'center', gap: 12 },
  // Icons of the parts start under the first letter of the household's name.
  inside: { paddingLeft: 44 },
  label: { flexShrink: 1 },
  space: { height: Spacing.two },
  foot: { borderTopWidth: 1, padding: 12, gap: Spacing.half },
  email: { paddingHorizontal: 12, paddingBottom: Spacing.one },
});
