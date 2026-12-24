import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirm } from '@/components/confirm';
import { isIcon } from '@/components/icon';
import { Button, ErrorText, Field, IconTile, Row, rowPadding } from '@/components/ui';
import { look, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';

type RowProps = {
  name: string;
  /** Null for a category inside a group, which shows no icon. */
  icon: string | null;
  canEdit: boolean;
  /** What happens to the expenses in it, said before removing. */
  removing: string;
  onRename: (name: string) => Promise<void>;
  onRemove: () => Promise<void>;
};

/** A category in a list. Tapping it opens its name for changing. */
export function CategoryRow({ name, icon, canEdit, removing, onRename, onRemove }: RowProps) {
  const [typed, setTyped] = useState<string>();
  const { run, busy, error } = useAction();

  if (typed === undefined) {
    return (
      <Row
        leading={icon === null ? undefined : <IconTile name={isIcon(icon) ? icon : 'other'} />}
        title={name}
        value={canEdit ? 'Edit' : undefined}
        accessibilityLabel={canEdit ? `Edit ${name}` : undefined}
        onPress={canEdit ? () => setTyped(name) : undefined}
      />
    );
  }
  const save = () =>
    run(async () => {
      await onRename(typed.trim());
      setTyped(undefined);
    });
  const remove = async () => {
    if (await confirm(`Remove ${name}?`, removing, 'Remove')) await run(onRemove);
  };
  return (
    <View style={styles.edit}>
      <Field label="Name" value={typed} onChangeText={setTyped} maxLength={40} autoFocus />
      <ErrorText>{error}</ErrorText>
      <View style={styles.buttons}>
        <Button small label="Save" onPress={save} busy={busy} disabled={!typed.trim() || typed.trim() === name} />
        <Button small kind="danger" label="Remove" accessibilityLabel={`Remove ${name}`} onPress={remove} disabled={busy} />
        <Button small kind="plain" label="Cancel" onPress={() => setTyped(undefined)} disabled={busy} />
      </View>
    </View>
  );
}

type AddProps = { label: string; onAdd: (name: string) => Promise<void>; /** In a card that has room around it already. */ inCard?: boolean };

export function AddCategoryRow({ label, onAdd, inCard }: AddProps) {
  const [name, setName] = useState<string>();
  const { run, busy, error } = useAction();

  if (name === undefined) {
    return (
      <View style={inCard ? styles.addInCard : styles.add}>
        <Button small kind="plain" icon="add" label={label} onPress={() => setName('')} />
      </View>
    );
  }
  const add = () =>
    run(async () => {
      await onAdd(name.trim());
      setName(undefined);
    });
  return (
    <View style={inCard ? styles.fields : styles.edit}>
      <Field label={label} value={name} onChangeText={setName} maxLength={40} autoFocus />
      <ErrorText>{error}</ErrorText>
      <View style={styles.buttons}>
        <Button small label="Add" accessibilityLabel={label} onPress={add} busy={busy} disabled={!name.trim()} />
        <Button small kind="plain" label="Cancel" onPress={() => setName(undefined)} disabled={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  edit: { padding: rowPadding, gap: Spacing.three },
  fields: { gap: Spacing.three },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  // The button has room of its own around its words, which here belongs to the row or card.
  addInCard: { flexDirection: 'row', marginLeft: look === 'web' ? -14 : -Spacing.three },
  add: { flexDirection: 'row', paddingHorizontal: rowPadding - (look === 'web' ? 14 : Spacing.three), paddingVertical: look === 'web' ? 6 : 0 },
});
