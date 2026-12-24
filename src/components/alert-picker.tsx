import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Chip, ChipRow, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { cityOf, delays, kindOf, minutesOf, readTime, showDelay, times, type Alert, type AlertKind } from '@/lib/alerts';

type Props = {
  label: string;
  about: 'list' | 'bill';
  /** Null follows everyone's choice, when that is on offer. */
  value: Alert | null;
  onChange: (value: Alert | null) => void;
  everyone?: Alert;
  timezone: string;
};

const choices: Record<Props['about'], { kind: AlertKind; label: string; start: Alert }[]> = {
  list: [
    { kind: 'now', label: 'Straight away', start: 'now' },
    { kind: 'later', label: 'After a while', start: '+60' },
    { kind: 'time', label: 'At a set time', start: '09:00' },
    { kind: 'off', label: 'Never', start: 'off' },
  ],
  bill: [
    { kind: 'time', label: 'On the day', start: '09:00' },
    { kind: 'off', label: 'Never', start: 'off' },
  ],
};

function describe(alert: Alert, about: Props['about'], timezone: string): string {
  switch (kindOf(alert)) {
    case 'now':
      return 'About a minute after the last item, so that several come together. Whoever added them is not told.';
    case 'later':
      return `${showDelay(minutesOf(alert))} after the first item, in one message with everything added by then that nobody has got yet.`;
    case 'off':
      return 'No messages about this.';
    case 'time': {
      const time = readTime(alert);
      if (!time) return '';
      const clock = `when it is ${time} in ${cityOf(timezone)}`;
      return about === 'list'
        ? `One message ${clock}, with everything added since the last one.`
        : `On the day a bill is due, ${clock}.`;
    }
  }
}

export function AlertPicker({ label, about, value, onChange, everyone, timezone }: Props) {
  const kind = value === null ? null : kindOf(value);
  const time = kind === 'time' ? readTime(value!) : null;
  const minutes = kind === 'later' ? minutesOf(value!) : 0;
  const explained = describe(value ?? everyone!, about, timezone);

  return (
    <View style={styles.wrap}>
      <ChipRow label={label}>
        {everyone !== undefined ? (
          <Chip
            label="Same as everyone"
            accessibilityLabel={`${label}: same as everyone`}
            selected={value === null}
            onPress={() => onChange(null)}
          />
        ) : null}
        {choices[about].map((c) => (
          <Chip
            key={c.kind}
            label={c.label}
            accessibilityLabel={`${label}: ${c.label.toLowerCase()}`}
            selected={kind === c.kind}
            onPress={() => (kind === c.kind ? undefined : onChange(c.start))}
          />
        ))}
      </ChipRow>
      {kind === 'later' ? (
        <ChipRow label="How long after the first item">
          {delays.map((d) => (
            <Chip key={d} label={showDelay(d)} selected={minutes === d} onPress={() => onChange(`+${d}`)} />
          ))}
        </ChipRow>
      ) : null}
      {kind === 'time' ? (
        <>
          <Field
            label="Time"
            accessibilityLabel={`${label}: time`}
            value={value!}
            onChangeText={onChange}
            placeholder="09:00"
            maxLength={8}
            keyboardType="numbers-and-punctuation"
            autoCorrect={false}
            error={value!.length >= 4 && !time ? 'Write the time like 09:00.' : undefined}
          />
          <View style={styles.row}>
            {times.map((t) => (
              <Chip key={t} label={t} accessibilityLabel={`${label}: ${t}`} selected={time === t} onPress={() => onChange(t)} />
            ))}
          </View>
        </>
      ) : null}
      {explained ? (
        <ThemedText type="small" themeColor="textSecondary">
          {explained}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
