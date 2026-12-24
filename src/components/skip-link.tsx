import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export const mainId = 'main';

/** The first thing the Tab key reaches on the web, to get past the sidebar. Out of sight until then. */
export function SkipLink() {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      role="button"
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={() => document.getElementById(mainId)?.focus()}
      style={[styles.link, { backgroundColor: theme.accent }, !focused && styles.hidden]}>
      <ThemedText type="strong" themeColor="onAccent">
        Skip to the page
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { position: 'absolute', top: Spacing.two, left: Spacing.two, zIndex: 10, padding: 12, borderRadius: 12 },
  hidden: { top: -100 },
});
