import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const common = ['EUR', 'INR', 'USD', 'GBP'];

type Props = { label: string; hint?: string; value: string; onChange: (currency: string) => void };

/** Quick picks for common currencies, or type any three-letter code. */
export function CurrencyField({ label, hint, value, onChange }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.wrap}>
      <Field
        label={label}
        hint={hint}
        value={value}
        onChangeText={(text) => onChange(text.toUpperCase().replace(/[^A-Z]/g, ''))}
        maxLength={3}
        autoCapitalize="characters"
        autoCorrect={false}
        placeholder="Three-letter code, e.g. EUR"
      />
      <View style={styles.chips}>
        {common.map((code) => (
          <Pressable
            key={code}
            role="button"
            accessibilityLabel={`${label}: ${code}`}
            accessibilityState={{ selected: value === code }}
            onPress={() => onChange(code)}
            style={[
              styles.chip,
              { borderColor: value === code ? theme.accent : theme.border },
              value === code && { backgroundColor: theme.backgroundSelected },
            ]}>
            <ThemedText type="smallBold">{code}</ThemedText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { minHeight: 44, minWidth: 60, borderWidth: 1, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
