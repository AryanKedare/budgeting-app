import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { LegalLinks } from '@/components/legal-links';
import { BalanceBars } from '@/components/people';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Columns, IconTile, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useWide } from '@/hooks/use-wide';
import type { Money } from '@/lib/expenses';

const features = [
  ['expenses', 'Split item by item', 'Say who shared what. Discounts, tax and tips follow, and every cent is accounted for.'],
  ['camera', 'Scan the bill', 'Take a photo of a grocery or restaurant bill and check the items instead of typing them.'],
  ['bills', 'Bills that come round again', 'Add rent, Wi-Fi and electricity once. When one is due, record it in a tap or two.'],
  ['settle', 'Settle up simply', 'See who can pay whom so that everybody is even. You pay each other outside the app.'],
  ['groceries', 'Shop from one list', 'Anybody adds what is needed, and phones with notifications on hear about it. Compare prices between stores.'],
  ['money', 'Keep your own budget', 'Add private expenses and see each month, your part of shared bills included.'],
  ['travel', 'Make room for a trip', 'Split a holiday with whoever comes along. It closes after the last day, and you settle up.'],
] as const;

const example: Money = {
  people: ['Asha', 'Ben', 'Cara'].map((name) => ({ id: name, userId: null, name, active: true, balance: '0' })),
  accounts: [],
  currencyLocked: true,
  seats: ['Asha', 'Ben', 'Cara'],
};
const exampleBalances = [
  { id: 'Asha', label: 'Asha', words: 'is owed €42.35', balance: '42.35' },
  { id: 'Ben', label: 'Ben', words: 'owes €30.10', balance: '-30.10' },
  { id: 'Cara', label: 'Cara', words: 'owes €12.25', balance: '-12.25' },
];

/** The public website: what visitors see in a browser before signing in. */
export default function Welcome() {
  const wide = useWide();
  return (
    <Screen centered narrow={!wide}>
      <View style={wide && styles.wide}>
        <Columns
          main={
            <View style={styles.hero}>
              <ThemedText type="title" role="heading" style={wide ? styles.big : styles.medium}>
                Know who paid, and who owes
              </ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.lead}>
                One shared place for the bills, groceries and dinners of the people you live with.
              </ThemedText>
              <View style={styles.action}>
                <Button label="Get started" onPress={() => router.push('/sign-in')} />
              </View>
            </View>
          }
          side={
            <Card title="An example household">
              <BalanceBars money={example} people={exampleBalances} />
            </Card>
          }
        />
      </View>
      <Card>
        <View style={wide && styles.grid}>
          {features.map(([icon, title, text]) => (
            <View key={title} style={[styles.feature, wide && styles.half]}>
              <IconTile name={icon} />
              <View style={styles.text}>
                <ThemedText type="strong" role="heading">
                  {title}
                </ThemedText>
                <ThemedText themeColor="textSecondary">{text}</ThemedText>
              </View>
            </View>
          ))}
        </View>
      </Card>
      <LegalLinks />
    </Screen>
  );
}

const styles = StyleSheet.create({
  wide: { paddingVertical: Spacing.six },
  hero: { gap: Spacing.three, paddingVertical: Spacing.three },
  medium: { fontSize: 36, lineHeight: 42 },
  big: { fontSize: 56, lineHeight: 60, letterSpacing: -1.2 },
  lead: { fontSize: 19, lineHeight: 28 },
  action: { alignItems: 'flex-start', paddingTop: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  feature: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12 },
  half: { width: '50%', paddingRight: Spacing.four },
  text: { flex: 1 },
});
