import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { FeaturePanels } from '@/components/feature-panels';
import { Icon } from '@/components/icon';
import { LegalLinks } from '@/components/legal-links';
import { ReceiptDemo } from '@/components/receipt-demo';
import { ThemedText } from '@/components/themed-text';
import { Button, Screen } from '@/components/ui';
import { heroEnd } from '@/constants/palette';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSidebar } from '@/hooks/use-wide';

const signIn = () => router.push('/sign-in');
const start = () => router.push('/sign-in?new=yes');

/** The public website: what visitors see in a browser before signing in. */
export default function Welcome() {
  const theme = useTheme();
  const wide = useSidebar(); // the same width that makes room for a sidebar
  return (
    <Screen centered narrow={false}>
      <View style={styles.bar}>
        <View style={[styles.mark, { backgroundColor: theme.hero }]}>
          <Icon name="home" size={20} color={theme.onHero} />
        </View>
        <ThemedText type="subtitle" style={styles.grow}>
          Household
        </ThemedText>
        <Button small kind="secondary" label="Sign in" onPress={signIn} />
      </View>

      <View style={[styles.hero, wide && styles.heroWide]}>
        <View style={[styles.pitch, wide && styles.pitchWide]}>
          <ThemedText role="heading" aria-level={1} style={[styles.headline, wide && styles.headlineWide]}>
            {'Split the bill,\n'}
            <ThemedText themeColor="accent" style={[styles.headline, wide && styles.headlineWide]}>
              not the household.
            </ThemedText>
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.lead}>
            Groceries, rent, dinners out: see who paid, who had what, and who owes whom, to the cent.
          </ThemedText>
          <View style={styles.start}>
            <Button label="Get started" onPress={start} />
          </View>
        </View>
        <View style={wide && styles.receipt}>
          <ReceiptDemo />
        </View>
      </View>

      <FeaturePanels />

      <View style={[styles.end, wide && styles.endWide, { backgroundColor: theme.hero }, endShade(theme.hero)]}>
        <View style={styles.endWords}>
          <ThemedText role="heading" aria-level={2} themeColor="onHero" style={styles.question}>
            So who paid for the milk?
          </ThemedText>
          <ThemedText themeColor="onHeroQuiet" style={styles.lead}>
            Start a household and send the others a code.
          </ThemedText>
        </View>
        <View style={styles.start}>
          <Button kind="secondary" label="Get started" onPress={start} />
        </View>
      </View>
      <LegalLinks />
    </Screen>
  );
}

const endShade = (from: string) => ({ backgroundImage: `linear-gradient(120deg, ${from}, ${heroEnd})` });

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: Spacing.two },
  mark: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1 },
  hero: { gap: 44, paddingTop: Spacing.four, paddingBottom: Spacing.five },
  heroWide: { flexDirection: 'row', alignItems: 'center', gap: Spacing.five, paddingTop: Spacing.three, paddingBottom: 48 },
  pitch: { gap: 20 },
  pitchWide: { flex: 1 },
  headline: { fontSize: 46, lineHeight: 48, fontWeight: 800, letterSpacing: -1.3 },
  headlineWide: { fontSize: 72, lineHeight: 76, letterSpacing: -2.4 },
  lead: { fontSize: 19, lineHeight: 28, maxWidth: 520 },
  start: { flexDirection: 'row', paddingTop: Spacing.two },
  receipt: { width: 420 },
  end: { borderRadius: 24, padding: 28, gap: 20 },
  endWide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 48 },
  endWords: { gap: 8, flexShrink: 1 },
  question: { fontSize: 34, lineHeight: 40, fontWeight: 700, letterSpacing: -1 },
});
