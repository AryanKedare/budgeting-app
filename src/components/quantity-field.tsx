import { StyleSheet, View } from 'react-native';

import { Chip, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { baseUnit, parseQuantity, typedUnits, type TypedUnit } from '@/lib/units';

type Props = {
  label: string;
  spoken?: string;
  value: string;
  unit: TypedUnit;
  onChange: (value: string, unit: TypedUnit) => void;
};

const names: Record<TypedUnit, string> = { kg: 'kg', g: 'g', l: 'L', ml: 'ml', piece: 'pieces' };
const spokenNames: Record<TypedUnit, string> = { kg: 'kilos', g: 'grams', l: 'litres', ml: 'millilitres', piece: 'pieces' };

/** How much of something: a number, and grams or kilos beside it. */
export function QuantityField({ label, spoken = label, value, unit, onChange }: Props) {
  const units = typedUnits[baseUnit(unit)];
  return (
    <View style={styles.row}>
      <View style={styles.amount}>
        <Field
          label={units.length > 1 ? label : `${label}, in ${names[unit]}`}
          accessibilityLabel={spoken}
          value={value}
          onChangeText={(typed) => onChange(typed, unit)}
          error={value.trim() && parseQuantity(value, unit) === null ? 'Type an amount like 1.5' : undefined}
          keyboardType="decimal-pad"
        />
      </View>
      {units.length > 1 ? (
        <View role="group" aria-label={`${spoken}: unit`} style={styles.units}>
          {units.map((u) => (
            <Chip
              key={u}
              label={names[u]}
              accessibilityLabel={`${spoken} in ${spokenNames[u]}`}
              selected={u === unit}
              onPress={() => onChange(value, u)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.two },
  amount: { flex: 1 },
  // Level with the box, below its label.
  units: { flexDirection: 'row', gap: Spacing.two, paddingTop: 30 },
});
