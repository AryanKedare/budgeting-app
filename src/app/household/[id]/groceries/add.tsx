import { router } from 'expo-router';
import { useState } from 'react';

import { QuantityField } from '@/components/quantity-field';
import { Button, Card, Chip, ChipRow, ErrorText, Field, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { addProduct } from '@/lib/groceries';
import { useHouseholdId } from '@/lib/household-id';
import { baseUnit, parseQuantity, unitNames, type TypedUnit, type Unit } from '@/lib/units';

export default function AddItem() {
  const id = useHouseholdId();
  const { run, busy, error } = useAction();
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<TypedUnit>('piece');
  const [amount, setAmount] = useState('');
  const stock = amount.trim() ? parseQuantity(amount, unit) : '0';

  const save = () =>
    run(async () => {
      const product = await addProduct(id, name.trim(), baseUnit(unit), stock!);
      router.replace(`/household/${id}/groceries/${product}`);
    });

  return (
    <Screen>
      <Card>
        <Field
          label="What is it?"
          hint="A short name that fits any brand or store, like Rice."
          value={name}
          onChangeText={setName}
          maxLength={60}
        />
        <ChipRow label="Counted by">
          {(Object.keys(unitNames) as Unit[]).map((u) => (
            <Chip
              key={u}
              label={unitNames[u]}
              selected={baseUnit(unit) === u}
              onPress={() => {
                if (baseUnit(unit) !== u) setUnit(u);
              }}
            />
          ))}
        </ChipRow>
        <QuantityField
          label="At home now (optional)"
          value={amount}
          unit={unit}
          onChange={(typed, u) => {
            setAmount(typed);
            setUnit(u);
          }}
        />
        <ErrorText>{error}</ErrorText>
        <Button label="Save item" onPress={save} busy={busy} disabled={!name.trim() || stock === null} />
      </Card>
    </Screen>
  );
}
