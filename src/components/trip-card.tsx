import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card, IconTile } from '@/components/ui';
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
    <Card>
      <View style={styles.row}>
        <IconTile name="travel" />
        <View style={styles.text}>
          <ThemedText type="strong">{showStage(household)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {showDates(household.starts_on!, household.ends_on!)}
          </ThemedText>
        </View>
      </View>
      {isOver(household) ? (
        <ThemedText type="small" themeColor="textSecondary">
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
