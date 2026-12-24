import { StyleSheet, View } from 'react-native';

import { Chip, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { isDate, localDate } from '@/lib/dates';

type Props = {
  label: string;
  value: string;
  onChange: (date: string) => void;
  /** Days offered as shortcuts, counted back from today. */
  quick?: { label: string; daysAgo: number }[];
};

const recent = [
  { label: 'Today', daysAgo: 0 },
  { label: 'Yesterday', daysAgo: 1 },
];

export function DateField({ label, value, onChange, quick = recent }: Props) {
  return (
    <View style={styles.wrap}>
      <Field
        label={label}
        value={value}
        onChangeText={onChange}
        placeholder="YYYY-MM-DD"
        maxLength={10}
        keyboardType="numbers-and-punctuation"
        autoCorrect={false}
        error={value.length >= 10 && !isDate(value) ? 'Write the date as year-month-day, like 2026-01-31.' : undefined}
      />
      <View style={styles.row}>
        {quick.map((day) => (
          <Chip
            key={day.label}
            label={day.label}
            selected={value === localDate(day.daysAgo)}
            onPress={() => onChange(localDate(day.daysAgo))}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
