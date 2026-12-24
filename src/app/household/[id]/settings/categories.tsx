import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { AddCategoryRow, CategoryRow } from '@/components/category-rows';
import { NoHousehold } from '@/components/no-household';
import { ThemedText } from '@/components/themed-text';
import { Card, ErrorText, Loading, Screen } from '@/components/ui';
import { useLoader } from '@/hooks/use-loader';
import {
  addCategory,
  groupsOf,
  insideOf,
  listCategories,
  removeCategory,
  renameCategory,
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
                <CategoryRow
                  key={c.id}
                  name={c.name}
                  icon={c === group ? (c.icon ?? 'other') : null}
                  canEdit={isAdmin}
                  removing={
                    c === group
                      ? 'Everything inside it is removed too. Its expenses stay, without a category.'
                      : `Its expenses stay, and move to ${group.name}.`
                  }
                  onRename={(name) => renameCategory(c.id, name).then(reload)}
                  onRemove={() => removeCategory(c.id).then(reload)}
                />
              ))}
              <AddCategoryRow label={`Add to ${group.name}`} onAdd={(name) => addCategory(id, name, group.id).then(reload)} />
            </Card>
          ))
        : null}
      {data ? (
        <Card list>
          <AddCategoryRow label="Add a new group" onAdd={(name) => addCategory(id, name, null).then(reload)} />
        </Card>
      ) : null}
    </Screen>
  );
}
