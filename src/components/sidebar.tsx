import { Link, usePathname, type Href } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/session';

/** Navigation that stays on screen on tablets and computers. */
export function Sidebar() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { households } = useSession();
  return (
    <ScrollView
      role="navigation"
      style={[styles.bar, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + Spacing.four }]}>
      <ThemedText type="subtitle" style={styles.heading}>
        Household
      </ThemedText>
      <Item href="/" label="All households" />
      <View style={[styles.line, { backgroundColor: theme.border }]} />
      {households?.map((h) => <Item key={h.id} href={`/household/${h.id}`} label={h.name} />)}
      <Item href="/household/new" label="+ New household" />
      <Item href="/household/join" label="+ Join with a code" />
      <View style={[styles.line, { backgroundColor: theme.border }]} />
      <Item href="/profile" label="Your profile" />
    </ScrollView>
  );
}

function Item({ href, label }: { href: Href; label: string }) {
  const theme = useTheme();
  const path = usePathname();
  // A household stays highlighted on the pages inside it.
  const active = path === href || (/^\/household\/[0-9a-f-]{36}$/.test(String(href)) && path.startsWith(`${href}/`));
  return (
    <Link
      href={href}
      dismissTo
      aria-current={active ? 'page' : undefined}
      style={[styles.item, { color: theme.text }, active && { backgroundColor: theme.backgroundSelected, fontWeight: 700 }]}>
      {label}
    </Link>
  );
}

const styles = StyleSheet.create({
  bar: { width: 260, flexGrow: 0, borderRightWidth: 1 },
  content: { padding: Spacing.three, gap: Spacing.one },
  heading: { paddingHorizontal: 12, paddingBottom: Spacing.two },
  item: { paddingHorizontal: 12, paddingVertical: 11, borderRadius: 10, fontSize: 16, lineHeight: 22, overflow: 'hidden' },
  line: { height: 1, marginVertical: Spacing.two },
});
