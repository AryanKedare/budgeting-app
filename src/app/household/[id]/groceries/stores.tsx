import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirm } from '@/components/confirm';
import { NoHousehold } from '@/components/no-household';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Loading, Row, rowPadding, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { addStore, getGroceries, removeStore, renameStore, type Store } from '@/lib/groceries';
import { useSession } from '@/lib/session';

type Reload = { reload: () => Promise<void> };

export default function Stores() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { households, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const { data, error, reload } = useLoader(useCallback(() => getGroceries(id), [id]));
  if (!household) return <NoHousehold reload={reload} />;
  const canEdit = (store: Store) => household.role === 'admin' || store.createdBy === session?.user.id;

  return (
    <Screen onRefresh={reload}>
      <ThemedText themeColor="textSecondary">
        Choose one of these when you record a grocery bill, and its prices are compared with the others.
      </ThemedText>
      <ErrorText>{error}</ErrorText>
      {!data && !error ? <Loading /> : null}
      {data && data.stores.length > 0 ? (
        <Card list>
          {data.stores.map((s) => (
            <StoreRow key={s.id} store={s} canEdit={canEdit(s)} reload={reload} />
          ))}
        </Card>
      ) : null}
      {data ? <AddStore household={id} reload={reload} /> : null}
    </Screen>
  );
}

function StoreRow({ store, canEdit, reload }: Reload & { store: Store; canEdit: boolean }) {
  const [name, setName] = useState<string>();
  const { run, busy, error } = useAction();
  const save = () =>
    run(async () => {
      await renameStore(store.id, name!.trim());
      await reload();
      setName(undefined);
    });
  const remove = async () => {
    const ok = await confirm(
      `Remove ${store.name}?`,
      'Its bills stay, without a store, and its prices are no longer compared. Prices added by hand are deleted.',
      'Remove',
    );
    if (!ok) return;
    await run(async () => {
      await removeStore(store.id);
      await reload();
    });
  };

  if (name === undefined) {
    return (
      <Row
        title={store.name}
        value={canEdit ? 'Edit' : undefined}
        accessibilityLabel={canEdit ? `Edit ${store.name}` : undefined}
        onPress={canEdit ? () => setName(store.name) : undefined}
      />
    );
  }
  return (
    <View style={styles.edit}>
      <Field label="Name" value={name} onChangeText={setName} maxLength={60} autoFocus />
      <ErrorText>{error}</ErrorText>
      <View style={styles.buttons}>
        <Button small label="Save" onPress={save} busy={busy} disabled={!name.trim() || name.trim() === store.name} />
        <Button small kind="danger" label="Remove" accessibilityLabel={`Remove ${store.name}`} onPress={remove} disabled={busy} />
        <Button small kind="plain" label="Cancel" onPress={() => setName(undefined)} disabled={busy} />
      </View>
    </View>
  );
}

function AddStore({ household, reload }: Reload & { household: string }) {
  const [name, setName] = useState('');
  const { run, busy, error } = useAction();
  const add = () =>
    run(async () => {
      await addStore(household, name.trim());
      await reload();
      setName('');
    });
  return (
    <Card title="Add a store">
      <Field label="Name of the store" value={name} onChangeText={setName} maxLength={60} />
      <ErrorText>{error}</ErrorText>
      <Button kind="secondary" label="Add store" onPress={add} busy={busy} disabled={!name.trim()} />
    </Card>
  );
}

const styles = StyleSheet.create({
  edit: { padding: rowPadding, gap: Spacing.three },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
