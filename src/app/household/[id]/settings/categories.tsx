import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirm } from '@/components/confirm';
import { isIcon } from '@/components/icon';
import { NoHousehold } from '@/components/no-household';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, IconTile, Loading, Row, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import {
  addCategory,
  findCategory,
  groupsOf,
  insideOf,
  listCategories,
  removeCategory,
  renameCategory,
  type Category,
} from '@/lib/categories';
import { useSession } from '@/lib/session';

export default function Categories() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const household = useSession().households?.find((h) => h.id === id);
  const { data, error, reload } = useLoader(useCallback(() => listCategories(id), [id]));
  if (!household) return <NoHousehold reload={reload} />;
  const isAdmin = household.role === 'admin';

  return (
    <Screen onRefresh={reload}>
      <ThemedText themeColor="textSecondary">
        {isAdmin
          ? 'Everybody can add categories. As an admin, you can also rename and remove them.'
          : 'Everybody can add categories. An admin can rename and remove them.'}
      </ThemedText>
      <ErrorText>{error}</ErrorText>
      {!data && !error ? <Loading /> : null}
      {data
        ? groupsOf(data).map((group) => (
            <Card key={group.id} list>
              {[group, ...insideOf(data, group.id)].map((c) => (
                <CategoryRow key={c.id} all={data} category={c} isAdmin={isAdmin} reload={reload} />
              ))}
              <AddCategory household={id} group={group} reload={reload} />
            </Card>
          ))
        : null}
      {data ? (
        <Card list>
          <AddCategory household={id} group={null} reload={reload} />
        </Card>
      ) : null}
    </Screen>
  );
}

type Reload = { reload: () => Promise<void> };

function CategoryRow({ all, category, isAdmin, reload }: Reload & { all: Category[]; category: Category; isAdmin: boolean }) {
  const [name, setName] = useState<string>();
  const { run, busy, error } = useAction();
  const isGroup = category.parent === null;
  const { icon, group } = findCategory(all, category.id)!;

  const save = () =>
    run(async () => {
      await renameCategory(category.id, name!.trim());
      await reload();
      setName(undefined);
    });
  const remove = async () => {
    const ok = await confirm(
      `Remove ${category.name}?`,
      isGroup
        ? 'Everything inside it is removed too. Its expenses stay, without a category.'
        : `Its expenses stay, and move to ${group.name}.`,
      'Remove',
    );
    if (!ok) return;
    await run(async () => {
      await removeCategory(category.id);
      await reload();
    });
  };

  if (name === undefined) {
    return (
      <Row
        leading={isGroup ? <IconTile name={isIcon(icon) ? icon : 'other'} /> : undefined}
        title={category.name}
        value={isAdmin ? 'Edit' : undefined}
        accessibilityLabel={isAdmin ? `Edit ${category.name}` : undefined}
        onPress={isAdmin ? () => setName(category.name) : undefined}
      />
    );
  }
  return (
    <View style={styles.edit}>
      <Field label="Name" value={name} onChangeText={setName} maxLength={40} autoFocus />
      <ErrorText>{error}</ErrorText>
      <View style={styles.buttons}>
        <Button small label="Save" onPress={save} busy={busy} disabled={!name.trim() || name.trim() === category.name} />
        <Button small kind="danger" label="Remove" accessibilityLabel={`Remove ${category.name}`} onPress={remove} disabled={busy} />
        <Button small kind="plain" label="Cancel" onPress={() => setName(undefined)} disabled={busy} />
      </View>
    </View>
  );
}

function AddCategory({ household, group, reload }: Reload & { household: string; group: Category | null }) {
  const [name, setName] = useState<string>();
  const { run, busy, error } = useAction();
  const label = group ? `Add to ${group.name}` : 'Add a new group';
  const add = () =>
    run(async () => {
      await addCategory(household, name!.trim(), group?.id ?? null);
      await reload();
      setName(undefined);
    });

  if (name === undefined) {
    return (
      <View style={styles.add}>
        <Button small kind="plain" icon="add" label={label} onPress={() => setName('')} />
      </View>
    );
  }
  return (
    <View style={styles.edit}>
      <Field label={label} value={name} onChangeText={setName} maxLength={40} autoFocus />
      <ErrorText>{error}</ErrorText>
      <View style={styles.buttons}>
        <Button small label="Add" accessibilityLabel="Add category" onPress={add} busy={busy} disabled={!name.trim()} />
        <Button small kind="plain" label="Cancel" onPress={() => setName(undefined)} disabled={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  edit: { padding: Spacing.three, gap: Spacing.three },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  add: { flexDirection: 'row' },
});
