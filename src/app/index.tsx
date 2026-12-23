import { Link, router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/session';

export default function Households() {
  const theme = useTheme();
  const { households, householdsError, reloadHouseholds } = useSession();
  useFocusEffect(
    useCallback(() => {
      void reloadHouseholds();
    }, [reloadHouseholds]),
  );

  return (
    <Screen onRefresh={reloadHouseholds}>
      <ErrorText>{householdsError}</ErrorText>
      {!households && !householdsError ? <Loading /> : null}
      {households?.length === 0 ? (
        <ThemedText themeColor="textSecondary">
          You are not in a household yet. Create one, or join with a code from someone you live with.
        </ThemedText>
      ) : null}
      {households?.map((h) => (
        <Link key={h.id} href={`/household/${h.id}`} asChild>
          <Pressable role="link" style={StyleSheet.flatten([styles.item, { backgroundColor: theme.backgroundElement }])}>
            <ThemedText style={styles.name}>{h.name}</ThemedText>
            {h.role === 'admin' ? <Badge label="Admin" /> : null}
          </Pressable>
        </Link>
      ))}
      <Button label="Create a household" onPress={() => router.push('/household/new')} />
      <Button kind="secondary" label="Join with a code" onPress={() => router.push('/household/join')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: {
    minHeight: 64,
    borderRadius: 16,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  name: { flex: 1, fontWeight: 600 },
});
