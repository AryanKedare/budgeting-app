import { StyleSheet, View } from 'react-native';

import { Art } from '@/components/household-art';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui';
import { showDates } from '@/lib/dates';
import type { HouseholdWithRole } from '@/lib/households';
import { isOver, showStage } from '@/lib/trips';

/** When the trip is, and what its end means. Nothing for a home. */
export function TripCard({ household }: { household: HouseholdWithRole }) {
  if (household.kind !== 'trip') return null;
  const reopen =
    household.role === 'admin'
      ? 'To add something late, move the last day in the trip’s settings.'
      : 'To add something late, ask an admin to move the last day.';
  return (
    <Card tone="stage">
      <View style={styles.row}>
        <View style={styles.text}>
          <ThemedText type="subtitle">{showStage(household)}</ThemedText>
          <ThemedText type="small">{showDates(household.starts_on!, household.ends_on!)}</ThemedText>
        </View>
        <Art name="suitcase" size={64} />
      </View>
      {isOver(household) ? (
        <ThemedText type="small">
          {`Expenses are closed. You can still settle up. ${reopen}`}
        </ThemedText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1 },
});
