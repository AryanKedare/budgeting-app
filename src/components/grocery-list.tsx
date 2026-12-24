import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ArtNote } from '@/components/headline';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ChipRow, ErrorText, Field, rowPadding } from '@/components/ui';
import { look, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import {
  addToList,
  editListItem,
  removeFromList,
  setGot,
  suggestForList,
  type GroceryList as List,
  type ListItem,
  type Product,
} from '@/lib/groceries';

type Props = {
  household: string;
  list: List;
  /** Offered as shortcuts. */
  products: Product[];
  nameOf: (person: string | null) => string;
  reload: () => Promise<void>;
};

/** What the household needs. Anybody can add to it, change it and tick things off. */
export function GroceryList({ household, list, products, nameOf, reload }: Props) {
  const { run, busy, error } = useAction();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const saving = useRef({ name: '', id: '' });
  const [editing, setEditing] = useState<string>();
  const [showGot, setShowGot] = useState(false);
  /** Shown at once, before the server has answered. */
  const [ticked, setTicked] = useState<Record<string, boolean>>({});

  const add = (what: string, howMuch: string) =>
    run(async () => {
      // Trying the same thing again keeps its id, in case only the reply was lost.
      if (saving.current.name !== what) saving.current = { name: what, id: randomUUID() };
      await addToList(household, saving.current.id, what, howMuch);
      saving.current = { name: '', id: '' };
      setName('');
      setAmount('');
      await reload();
    });
  const submit = () => (name.trim() && !busy ? add(name.trim(), amount.trim()) : undefined);
  const tick = async (item: ListItem, got: boolean) => {
    setTicked((old) => ({ ...old, [item.id]: got }));
    await run(async () => {
      await setGot(item.id, got);
      await reload();
    });
    setTicked(({ [item.id]: _, ...others }) => others);
  };

  const offered = suggestForList(products, list.open, name);
  const row = (item: ListItem, got: boolean) => (
    <ItemRow
      key={item.id}
      item={item}
      got={ticked[item.id] ?? got}
      note={`${nameOf(item.by)} ${got ? 'got' : 'added'} it`}
      onTick={() => tick(item, !got)}
      onEdit={got ? undefined : () => setEditing(item.id)}
    />
  );

  return (
    <>
      <Card title={list.open.length > 0 ? `Grocery list (${list.open.length})` : 'Grocery list'}>
        <View style={styles.fields}>
          <View style={styles.name}>
            <Field
              label="Add to the list"
              value={name}
              onChangeText={setName}
              onSubmitEditing={submit}
              submitBehavior="submit"
              returnKeyType="done"
              maxLength={60}
            />
          </View>
          <Button label="Add" accessibilityLabel="Add to the list" onPress={submit} busy={busy && Boolean(name)} disabled={!name.trim()} />
        </View>
        {name.trim() ? (
          <Field
            label="How much (optional)"
            value={amount}
            onChangeText={setAmount}
            onSubmitEditing={submit}
            submitBehavior="submit"
            returnKeyType="done"
            maxLength={60}
          />
        ) : null}
        {offered.length > 0 ? (
          <ChipRow label={name.trim() ? 'Do you mean' : 'Not at home'}>
            {offered.map((p) => (
              <Chip
                key={p.id}
                icon="add"
                label={p.name}
                accessibilityLabel={`Add ${p.name} to the list`}
                selected={false}
                disabled={busy}
                onPress={() => add(p.name, name.trim() ? amount.trim() : '')}
              />
            ))}
          </ChipRow>
        ) : null}
        <ErrorText>{error}</ErrorText>
        {list.open.length === 0 ? (
          <ArtNote art="loaf">Nothing to buy. Everybody here sees what is added, and can tick it off.</ArtNote>
        ) : null}
      </Card>
      {list.open.length > 0 ? (
        <Card list>
          {list.open.map((item) =>
            editing === item.id ? (
              <EditItem key={item.id} item={item} reload={reload} close={() => setEditing(undefined)} />
            ) : (
              row(item, false)
            ),
          )}
        </Card>
      ) : null}
      {list.got.length > 0 ? (
        showGot ? (
          <Card title="Got this week" list>
            {list.got.map((item) => row(item, true))}
          </Card>
        ) : (
          <Button kind="plain" label={`Show what was got this week (${list.got.length})`} onPress={() => setShowGot(true)} />
        )
      ) : null}
    </>
  );
}

type RowProps = { item: ListItem; got: boolean; note: string; onTick: () => void; onEdit?: () => void };

function ItemRow({ item, got, note, onTick, onEdit }: RowProps) {
  const theme = useTheme();
  const spoken = [item.name, item.amount].filter(Boolean).join(', ');
  const words = (
    <>
      <ThemedText type="strong" themeColor={got ? 'textSecondary' : 'text'} style={got && styles.struck}>
        {item.name}
        {item.amount ? <ThemedText themeColor="textSecondary">{` · ${item.amount}`}</ThemedText> : null}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {note}
      </ThemedText>
    </>
  );
  return (
    <View style={styles.row}>
      <Pressable
        role="checkbox"
        aria-checked={got}
        accessibilityState={{ checked: got }}
        accessibilityLabel={`Got ${spoken}`}
        onPress={onTick}
        style={styles.tick}>
        <View style={[styles.box, { borderColor: got ? theme.accent : look === 'ios' ? theme.outline : theme.textSecondary }, got && { backgroundColor: theme.accent }]}>
          {got ? <Icon name="check" size={16} color={theme.onAccent} /> : null}
        </View>
      </Pressable>
      {onEdit ? (
        <Pressable role="button" accessibilityLabel={`Change ${spoken}. ${note}`} onPress={onEdit} style={styles.words}>
          {words}
        </Pressable>
      ) : (
        <View style={styles.words}>{words}</View>
      )}
    </View>
  );
}

function EditItem({ item, reload, close }: { item: ListItem; reload: () => Promise<void>; close: () => void }) {
  const { run, busy, error } = useAction();
  const [name, setName] = useState(item.name);
  const [amount, setAmount] = useState(item.amount);
  const finish = (action: () => Promise<unknown>) =>
    run(async () => {
      await action();
      await reload();
      close();
    });
  return (
    <View style={styles.edit}>
      <Field label="Name" value={name} onChangeText={setName} maxLength={60} />
      <Field label="How much" value={amount} onChangeText={setAmount} maxLength={60} />
      <ErrorText>{error}</ErrorText>
      <View style={styles.buttons}>
        <Button
          small
          label="Save"
          busy={busy}
          disabled={!name.trim()}
          onPress={() => finish(() => editListItem(item.id, name.trim(), amount.trim()))}
        />
        <Button
          small
          kind="danger"
          label="Remove"
          accessibilityLabel={`Remove ${item.name}`}
          disabled={busy}
          onPress={() => finish(() => removeFromList(item.id))}
        />
        <Button small kind="plain" label="Cancel" disabled={busy} onPress={close} />
      </View>
    </View>
  );
}

const boxSize = look === 'android' ? 20 : 26;

const styles = StyleSheet.create({
  fields: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  name: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'stretch', paddingRight: Spacing.three },
  // The circle starts where the words in other cards start, and all of the space around it can be touched.
  tick: { paddingLeft: rowPadding, paddingRight: 14, minHeight: 60, justifyContent: 'center' },
  // A circle as in Apple's Reminders; Material's checkbox is square.
  box: { width: boxSize, height: boxSize, borderRadius: look === 'android' ? 2 : boxSize / 2, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, justifyContent: 'center', paddingVertical: 10 },
  struck: { textDecorationLine: 'line-through' },
  edit: { padding: rowPadding, gap: 12 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
