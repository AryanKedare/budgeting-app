import { Link, Slot, useLocalSearchParams, usePathname } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { sectionsOf } from '@/components/sidebar';
import { ThemedText } from '@/components/themed-text';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSidebar } from '@/hooks/use-wide';
import { useSession } from '@/lib/session';

/** In a phone-sized browser: a Material 3 navigation bar. Big screens use the sidebar instead. */
export function HouseholdTabs() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = usePathname();
  const household = useSession().households?.find((h) => h.id === id);
  const sidebar = useSidebar();
  return (
    <View style={styles.page}>
      <View style={styles.page}>
        <Slot />
      </View>
      {sidebar || !household ? null : (
        <View role="navigation" aria-label={household.name} style={[styles.bar, { backgroundColor: theme.card }]}>
          {sectionsOf(household).map(({ href, label, icon, isCurrent }) => {
            const current = isCurrent(path);
            return (
              <Link key={label} href={href} aria-current={current ? 'page' : undefined} style={styles.link}>
                <View style={styles.tab}>
                  <View style={[styles.pill, current && { backgroundColor: theme.soft }]}>
                    <Icon name={icon} size={24} color={current ? theme.onSoft : theme.textSecondary} />
                  </View>
                  <ThemedText type="smallBold" themeColor={current ? 'text' : 'textSecondary'} style={styles.label}>
                    {label}
                  </ThemedText>
                </View>
              </Link>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  bar: { flexDirection: 'row', paddingTop: 10, paddingBottom: 12 },
  link: { display: 'flex', flex: 1, borderRadius: Radius.field },
  tab: { flex: 1, alignItems: 'center', gap: 4 },
  pill: { width: 60, height: 32, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 12, lineHeight: 16 },
});
