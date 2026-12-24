import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Chip, ChipRow, ErrorText, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { addStore, type Store } from '@/lib/groceries';

type Props = {
  household: string;
  label: string;
  stores: Store[];
  value: string | null;
  /** Fills in a new store's name, such as the one on a scanned bill. */
  suggested?: string;
  onChange: (store: string | null, name: string) => void;
  reload: () => Promise<void>;
};

/** Which store. Tapping the chosen one clears it, and new ones can be added on the spot. */
export function StorePicker({ household, label, stores, value, suggested = '', onChange, reload }: Props) {
  const [name, setName] = useState<string>();
  const { run, busy, error } = useAction();
  const add = () =>
    run(async () => {
      const id = await addStore(household, name!.trim());
      await reload();
      onChange(id, name!.trim());
      setName(undefined);
    });

  return (
    <View style={styles.wrap}>
      <ChipRow label={label}>
        {stores.map((s) => (
          <Chip
            key={s.id}
            label={s.name}
            accessibilityLabel={`Store: ${s.name}`}
            selected={value === s.id}
            onPress={() => onChange(value === s.id ? null : s.id, s.name)}
          />
        ))}
        {name === undefined ? (
          <Chip label="New store" icon="add" selected={false} onPress={() => setName(suggested.slice(0, 60))} />
        ) : null}
      </ChipRow>
      {name === undefined ? null : (
        <>
          <Field label="Name of the store" value={name} onChangeText={setName} maxLength={60} autoFocus />
          <ErrorText>{error}</ErrorText>
          <View style={styles.row}>
            <Button small label="Add store" onPress={add} busy={busy} disabled={!name.trim()} />
            <Button small kind="plain" label="Cancel" onPress={() => setName(undefined)} disabled={busy} />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  row: { flexDirection: 'row', gap: Spacing.two },
});
