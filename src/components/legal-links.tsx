import { Link } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { legalNames, legalPages } from '@/constants/legal';
import { useTheme } from '@/hooks/use-theme';

/** Links to the public pages, for the bottom of a page. */
export function LegalLinks() {
  const theme = useTheme();
  return (
    <View role="navigation" aria-label="About Household" style={styles.links}>
      {legalNames.map((name) => (
        <Link key={name} href={`/legal/${name}`} style={styles.link}>
          <ThemedText type="small" style={{ color: theme.accent }}>
            {legalPages[name].title}
          </ThemedText>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: Spacing.three },
  link: { paddingVertical: 12 },
});
