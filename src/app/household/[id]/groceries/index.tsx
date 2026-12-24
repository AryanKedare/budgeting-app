import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { GroceryList } from '@/components/grocery-list';
import { NoHousehold } from '@/components/no-household';
import { PushCard } from '@/components/push-card';
import { ThemedText } from '@/components/themed-text';
import { Card, Columns, Empty, ErrorText, Field, IconTile, Loading, Row, Screen } from '@/components/ui';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import { getMoney } from '@/lib/expenses';
import { cheapestFirst, getGroceries, getList, type Product } from '@/lib/groceries';
import { compare } from '@/lib/money';
import { useSession } from '@/lib/session';
import { showPerUnit, showQuantity } from '@/lib/units';

/** With fewer items than this, looking is quicker than typing. */
const searchFrom = 8;

export default function GroceriesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { households, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const wide = useWide();
  const load = useCallback(async () => {
    const [groceries, money] = await Promise.all([getGroceries(id), getMoney(id)]);
    return { ...groceries, people: money.people };
  }, [id]);
  const { data, error, reload: reloadStock } = useLoader(load);
  // On its own, because it changes with every tick.
  const list = useLoader(useCallback(() => getList(id), [id]));
  const reload = async () => {
    await Promise.all([reloadStock(), list.reload()]);
  };
  const [search, setSearch] = useState('');
  if (!household) return <NoHousehold reload={reload} />;

  const products = data?.products ?? [];
  const wanted = search.trim().toLowerCase();
  const found = products.filter((p) => p.name.toLowerCase().includes(wanted));
  const isHome = (p: Product) => compare(p.stock, '0') > 0;
  const nameOf = (person: string | null) => {
    const found = data?.people.find((p) => p.id === person);
    return found && found.userId === session?.user.id ? 'You' : (found?.name ?? 'Someone');
  };
  const add = { label: 'Track an item', icon: 'add', onPress: () => router.push(`/household/${id}/groceries/add`) } as const;

  const row = (p: Product) => {
    const [best] = cheapestFirst(p.prices);
    const store = data?.stores.find((s) => s.id === best?.store)?.name;
    const price = best && showPerUnit(best, p.unit, household.currency);
    return (
      <Row
        key={p.id}
        title={p.name}
        subtitle={price ? `${p.prices.length > 1 ? 'Cheapest at' : 'At'} ${store}, ${price}` : 'No prices yet'}
        value={isHome(p) ? showQuantity(p.stock, p.unit) : 'None left'}
        href={`/household/${id}/groceries/${p.id}`}
      />
    );
  };
  const stock = (title: string, items: Product[]) =>
    items.length > 0 ? (
      <Card title={title} list>
        {items.map(row)}
      </Card>
    ) : null;

  return (
    <Screen onRefresh={reload} narrow={!wide}>
      <ErrorText>{error ?? list.error}</ErrorText>
      {(!data || !list.data) && !error && !list.error ? <Loading /> : null}
      {data && list.data ? (
        <Columns
          main={
            <>
              <GroceryList household={id} list={list.data} products={products} nameOf={nameOf} reload={list.reload} />
              <PushCard prompt />
              {products.length === 0 ? (
                <Empty icon="groceries" title="Nothing tracked at home yet" action={add}>
                  Items appear here when you record a grocery bill. You will see what is at home, and which store is cheapest.
                </Empty>
              ) : null}
              {products.length >= searchFrom ? (
                <Field label="Find an item at home" value={search} onChangeText={setSearch} inputMode="search" autoCorrect={false} />
              ) : null}
              {products.length > 0 && found.length === 0 ? (
                <ThemedText themeColor="textSecondary">No item has that in its name.</ThemedText>
              ) : null}
              {stock('At home', found.filter(isHome))}
              {stock('Not at home', found.filter((p) => !isHome(p)))}
            </>
          }
          side={
            <Card list>
              <Row
                leading={<IconTile name="store" />}
                title="Stores"
                subtitle={data.stores.map((s) => s.name).join(', ') || 'Add the ones you go to'}
                href={`/household/${id}/groceries/stores`}
              />
              {products.length > 0 ? (
                <Row
                  leading={<IconTile name="add" />}
                  title="Track an item"
                  subtitle="Follow what is at home and what it costs"
                  href={`/household/${id}/groceries/add`}
                />
              ) : null}
              <Row
                leading={<IconTile name="notifications" />}
                title="Notifications"
                subtitle="When to hear about new items"
                href={`/household/${id}/settings/notifications`}
                elsewhere
              />
            </Card>
          }
        />
      ) : null}
    </Screen>
  );
}
