import { StyleSheet, View } from 'react-native';

import { QuantityField } from '@/components/quantity-field';
import { Chip, ChipRow, ErrorText, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { Item } from '@/lib/expenses';
import { matchProduct, suggestProducts, type Groceries, type Product } from '@/lib/groceries';
import { baseUnit, parseQuantity, showQuantity, unitNames, type TypedUnit, type Unit } from '@/lib/units';

/** What a line on a bill is at home, while it is being filled in. */
export type Tracked = {
  product: string | null;
  /** Set when it is something new, with the name to keep it under. */
  newName: string | null;
  amount: string;
  unit: TypedUnit;
  /** True once the person has chosen, so that typing no longer changes it for them. */
  decided: boolean;
};

export const untracked: Tracked = { product: null, newName: null, amount: '', unit: 'piece', decided: false };

export function trackedFrom(item: Item, { products }: Groceries): Tracked {
  const product = products.find((p) => p.id === item.product);
  if (!product) return { ...untracked, decided: true };
  return { product: product.id, newName: null, amount: item.quantity ?? '', unit: product.unit, decided: true };
}

const linkTo = (item: Tracked, product: Product): Partial<Tracked> => ({
  product: product.id,
  newName: null,
  // An amount in grams still counts for something weighed, but "2 pieces" says nothing about kilos.
  ...(baseUnit(item.unit) !== product.unit && { unit: product.unit, amount: '' }),
});

/** Recognises an item by its name, or by how a past bill wrote it. */
export function recognise(item: Tracked, name: string, groceries: Groceries): Partial<Tracked> {
  if (item.decided) return {};
  const product = matchProduct(groceries, name);
  return product ? linkTo(item, product) : { product: null };
}

const nameTaken = (item: Tracked, { products }: Groceries) =>
  products.some((p) => p.name.toLowerCase() === item.newName?.trim().toLowerCase());

/** Whether this can be saved as it stands. An amount is optional, but must be clear if there is one. */
export const trackedReady = (item: Tracked, groceries: Groceries) =>
  item.newName === null && !item.product
    ? true
    : (!item.amount.trim() || parseQuantity(item.amount, item.unit) !== null) &&
      (item.newName === null || (item.newName.trim() !== '' && !nameTaken(item, groceries)));

/** The part of a saved item that says what it is at home. */
export const trackedInput = (item: Tracked) => ({
  product: item.product,
  quantity: item.product || item.newName !== null ? parseQuantity(item.amount, item.unit) : null,
  ...(item.newName !== null && { new_product: { name: item.newName.trim(), unit: baseUnit(item.unit) } }),
});

type Props = {
  groceries: Groceries;
  /** "Item 2", for screen readers. */
  spoken: string;
  name: string;
  item: Tracked;
  onChange: (change: Partial<Tracked>) => void;
};

export function ItemTracker({ groceries, spoken, name, item, onChange }: Props) {
  const linked = groceries.products.find((p) => p.id === item.product);
  const suggestions = suggestProducts(groceries, item.newName ?? name).filter((p) => p.id !== linked?.id);
  const isNew = item.newName !== null;
  const last = groceries.known.find((k) => k.name === name.trim().toLowerCase() && k.product === linked?.id)?.quantity;
  if (!name.trim() && !linked && !isNew) return null;

  return (
    <>
      <ChipRow label="Keep track of it as (optional)">
        {[...(linked ? [linked] : []), ...suggestions].map((p) => (
          <Chip
            key={p.id}
            label={p.name}
            accessibilityLabel={`${spoken}: keep track as ${p.name}`}
            selected={p === linked}
            onPress={() => onChange({ decided: true, ...(p === linked ? { product: null } : linkTo(item, p)) })}
          />
        ))}
        <Chip
          label="Something new"
          icon="add"
          accessibilityLabel={`${spoken}: something new`}
          selected={isNew}
          onPress={() => onChange({ decided: true, product: null, newName: isNew ? null : name.trim().slice(0, 60) })}
        />
      </ChipRow>
      {isNew ? (
        <>
          <Field
            label="Name to keep it under"
            accessibilityLabel={`${spoken}: name to keep it under`}
            hint="A short one that fits any brand or store, like Rice."
            value={item.newName ?? ''}
            onChangeText={(newName) => onChange({ newName })}
            maxLength={60}
          />
          <ErrorText>
            {nameTaken(item, groceries) ? 'You already keep track of something with this name. Choose it above.' : undefined}
          </ErrorText>
          <ChipRow label="Counted by">
            {(Object.keys(unitNames) as Unit[]).map((unit) => (
              <Chip
                key={unit}
                label={unitNames[unit]}
                accessibilityLabel={`${spoken}: ${unitNames[unit]}`}
                selected={baseUnit(item.unit) === unit}
                onPress={() => {
                  if (baseUnit(item.unit) !== unit) onChange({ unit, amount: '' });
                }}
              />
            ))}
          </ChipRow>
        </>
      ) : null}
      {linked || isNew ? (
        <View style={styles.amount}>
          <QuantityField
            label="Amount bought"
            spoken={`${spoken}: amount bought`}
            value={item.amount}
            unit={item.unit}
            onChange={(amount, unit) => onChange({ amount, unit })}
          />
          {linked && last && !item.amount.trim() ? (
            <View style={styles.start}>
              <Chip
                label={`${showQuantity(last, linked.unit)}, as last time`}
                accessibilityLabel={`${spoken}: ${showQuantity(last, linked.unit)}, as last time`}
                selected={false}
                onPress={() => onChange({ amount: last, unit: linked.unit })}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  amount: { gap: Spacing.two },
  start: { alignItems: 'flex-start' },
});
