import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { fieldContent, FieldBox, useRipple } from '@/components/ui';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { isDate, localDate, showDate } from '@/lib/dates';

export type DateInputProps = {
  label: string;
  value: string;
  onChange: (date: string) => void;
  /** The first day that can be chosen. */
  from?: string;
};

// Noon, so that no clock change can move it to another day.
const toDate = (day: string) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, 12);
};
const toDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The phone's own calendar: Apple's compact picker on iPhone, Material's dialog on Android.
 * date-input.web.tsx is the browser's version.
 */
export function DateInput({ label, value, onChange, from }: DateInputProps) {
  const theme = useTheme();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const ripple = useRipple();
  const [open, setOpen] = useState(false);
  const day = isDate(value) ? value : localDate();
  const shared = {
    mode: 'date',
    value: toDate(day),
    minimumDate: from && isDate(from) ? toDate(from) : undefined,
    accentColor: theme.accent,
    themeVariant: scheme,
  } as const;

  if (Platform.OS === 'ios') {
    return (
      <View style={styles.row}>
        <ThemedText style={styles.label}>{label}</ThemedText>
        <DateTimePicker {...shared} display="compact" onValueChange={(_event, date) => onChange(toDay(date))} />
      </View>
    );
  }
  return (
    <>
      <Pressable role="button" accessibilityLabel={`${label}, ${showDate(day)}`} onPress={() => setOpen(true)} android_ripple={ripple}>
        <FieldBox label={label} focused={open}>
          <View style={[fieldContent, styles.row]}>
            <ThemedText>{showDate(day)}</ThemedText>
            <Icon name="calendar" color={theme.textSecondary} />
          </View>
        </FieldBox>
      </Pressable>
      {open ? (
        <DateTimePicker
          {...shared}
          presentation="dialog"
          onValueChange={(_event, date) => {
            setOpen(false);
            onChange(toDay(date));
          }}
          onDismiss={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  label: { flexShrink: 1 },
});
