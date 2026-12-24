import { StyleSheet, View } from 'react-native';

import { DateInput } from '@/components/date-input';
import { Chip } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { localDate } from '@/lib/dates';

type Props = {
  label: string;
  value: string;
  onChange: (date: string) => void;
  /** The first day that can be chosen. */
  from?: string;
  /** Days offered as shortcuts. */
  quick?: { label: string; date: string }[];
};

export function DateField({ label, value, onChange, from, quick }: Props) {
  const days = quick ?? [
    { label: 'Today', date: localDate() },
    { label: 'Yesterday', date: localDate(1) },
  ];
  return (
    <View style={styles.wrap}>
      <DateInput label={label} value={value} onChange={onChange} from={from} />
      {days.length > 0 ? (
        <View role="group" aria-label={label} style={styles.row}>
          {days.map((day) => (
            <Chip key={day.label} label={day.label} selected={value === day.date} onPress={() => onChange(day.date)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
