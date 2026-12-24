import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { isIcon } from '@/components/icon';
import { Button, Chip, ChipRow, ErrorText, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { addCategory, findCategory, groupsOf, insideOf, type Category } from '@/lib/categories';

type Props = {
  household: string;
  categories: Category[];
  value: string | null;
  onChange: (category: string | null) => void;
  reload: () => Promise<void>;
};

/** A group first, then what is inside it. Both are optional; tapping the chosen one clears it. */
export function CategoryPicker({ household, categories, value, onChange, reload }: Props) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const { run, busy, error } = useAction();
  const group = findCategory(categories, value)?.group;

  const add = () =>
    run(async () => {
      if (!group) return;
      const id = await addCategory(household, name.trim(), group.id);
      await reload();
      onChange(id);
      setName('');
      setAdding(false);
    });

  return (
    <View style={styles.wrap}>
      <ChipRow label="Category (optional)">
        {groupsOf(categories).map((c) => (
          <Chip
            key={c.id}
            label={c.name}
            icon={isIcon(c.icon) ? c.icon : 'other'}
            accessibilityLabel={`Category: ${c.name}`}
            selected={group?.id === c.id}
            onPress={() => {
              setAdding(false);
              onChange(group?.id === c.id ? null : c.id);
            }}
          />
        ))}
      </ChipRow>
      {group ? (
        <ChipRow label={`Which kind of ${group.name.toLowerCase()}?`}>
          {insideOf(categories, group.id).map((c) => (
            <Chip
              key={c.id}
              label={c.name}
              icon={isIcon(c.icon) ? c.icon : undefined}
              accessibilityLabel={`${group.name}: ${c.name}`}
              selected={value === c.id}
              onPress={() => onChange(value === c.id ? group.id : c.id)}
            />
          ))}
          {adding ? null : (
            <Chip label="New" icon="add" accessibilityLabel={`New kind of ${group.name.toLowerCase()}`} selected={false} onPress={() => setAdding(true)} />
          )}
        </ChipRow>
      ) : null}
      {group && adding ? (
        <>
          <Field label={`New in ${group.name}`} value={name} onChangeText={setName} maxLength={40} autoFocus />
          <ErrorText>{error}</ErrorText>
          <View style={styles.row}>
            <Button small label="Add" accessibilityLabel="Add category" onPress={add} busy={busy} disabled={!name.trim()} />
            <Button small kind="plain" label="Cancel" onPress={() => setAdding(false)} disabled={busy} />
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  row: { flexDirection: 'row', gap: Spacing.two },
});
