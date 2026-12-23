import { router } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';

const features = [
  ['Your people', 'Create a household and invite everyone with a code. Belong to as many households as you need.'],
  ['An admin in charge', 'Admins manage who is in the household, who else is an admin, and its settings.'],
  ['Any screen', 'Use it on your phone, or open it here with more room to work.'],
];

/** The public website: what visitors see in a browser before signing in. */
export default function Welcome() {
  const wide = useWindowDimensions().width >= 760;
  return (
    <Screen narrow={false}>
      <View style={styles.hero}>
        <ThemedText type="title" role="heading" style={wide && styles.big}>
          Run your home together
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.lead}>
          One shared place for the people you live with.
        </ThemedText>
        <View style={styles.action}>
          <Button label="Get started" onPress={() => router.push('/sign-in')} />
        </View>
      </View>
      <View style={[styles.features, wide && styles.featuresWide]}>
        {features.map(([title, text]) => (
          <View key={title} style={wide && styles.feature}>
            <Card title={title}>
              <ThemedText themeColor="textSecondary">{text}</ThemedText>
            </Card>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { paddingVertical: Spacing.six, gap: Spacing.three },
  big: { fontSize: 52, lineHeight: 60 },
  lead: { fontSize: 18, lineHeight: 28 },
  action: { alignItems: 'flex-start' },
  features: { gap: Spacing.three },
  featuresWide: { flexDirection: 'row' },
  feature: { flex: 1 },
});
