import { Link } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const seen = 'storage-notice-seen';

/**
 * The cookie banner, on the web. Only necessary things are stored, so there is no choice to offer, and
 * it does not pretend there is. Anything that does need consent (analytics, ads) must not load before
 * somebody has agreed to it here, with refusing as easy as agreeing.
 */
export function StorageNotice() {
  const theme = useTheme();
  const [open, setOpen] = useState(() => Platform.OS === 'web' && !localStorage.getItem(seen));
  if (!open) return null;
  return (
    <View role="region" aria-label="Cookies" style={[styles.bar, { backgroundColor: theme.card, borderTopColor: theme.border }]}>
      <ThemedText type="small" style={styles.text}>
        Household only stores what it needs to work, such as your sign-in. No ads, no tracking.{' '}
        <Link href="/legal/cookies" style={[styles.link, { color: theme.accent }]}>
          Cookie policy
        </Link>
      </ThemedText>
      <Button
        small
        kind="secondary"
        label="OK"
        accessibilityLabel="OK, close this notice"
        onPress={() => {
          localStorage.setItem(seen, 'yes');
          setOpen(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  text: { flexShrink: 1 },
  link: { textDecorationLine: 'underline' },
});
