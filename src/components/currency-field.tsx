import { StyleSheet, View } from 'react-native';

import { Chip, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';

const common = ['EUR', 'INR', 'USD', 'GBP'];

type Props = {
  label: string;
  hint?: string;
  value: string;
  onChange: (currency: string) => void;
  /** Set when the currency can no longer change; `hint` should say why. */
  locked?: boolean;
};

/** Quick picks for common currencies, or type any three-letter code. */
export function CurrencyField({ label, hint, value, onChange, locked }: Props) {
  return (
    <View style={styles.wrap}>
      <Field
        label={label}
        hint={hint}
        value={value}
        editable={!locked}
        onChangeText={(text) => onChange(text.toUpperCase().replace(/[^A-Z]/g, ''))}
        maxLength={3}
        autoCapitalize="characters"
        autoCorrect={false}
        placeholder="Three-letter code, e.g. EUR"
      />
      {locked ? null : (
        <View style={styles.chips}>
          {common.map((code) => (
            <Chip
              key={code}
              label={code}
              accessibilityLabel={`${label}: ${code}`}
              selected={value === code}
              onPress={() => onChange(code)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
