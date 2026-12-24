import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { NoHousehold } from '@/components/no-household';
import { ThemedText } from '@/components/themed-text';
import { Card, Columns, Empty, ErrorText, Field, IconTile, Loading, Row, Screen } from '@/components/ui';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import { cheapestFirst, getGroceries, type Product } from '@/lib/groceries';
import { compare } from '@/lib/money';
import { useSession } from '@/lib/session';
import { showPerUnit, showQuantity } from '@/lib/units';

/** With fewer items than this, looking is quicker than typing. */
const searchFrom = 8;

export default function GroceriesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const household = useSession().households?.find((h) => h.id === id);
  const wide = useWide();
  const { data, error, reload } = useLoader(useCallback(() => getGroceries(id), [id]));
  const [search, setSearch] = useState('');
  if (!household) return <NoHousehold reload={reload} />;

  const products = data?.products ?? [];
  const wanted = search.trim().toLowerCase();
  const found = products.filter((p) => p.name.toLowerCase().includes(wanted));
  const isHome = (p: Product) => compare(p.stock, '0') > 0;
  const add = { label: 'Add item', icon: 'add', onPress: () => router.push(`/household/${id}/groceries/add`) } as const;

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
  const list = (title: string, items: Product[]) =>
    items.length > 0 ? (
      <Card title={title} list>
        {items.map(row)}
      </Card>
    ) : null;

  return (
    <Screen onRefresh={reload} narrow={!wide} action={products.length > 0 ? add : undefined}>
      <ErrorText>{error}</ErrorText>
      {!data && !error ? <Loading /> : null}
      {data ? (
        <Columns
          main={
            products.length === 0 ? (
              <Empty icon="groceries" title="Nothing here yet" action={add}>
                Items appear here when you record a grocery bill. You will see what is at home, and which store is cheapest.
              </Empty>
            ) : (
              <>
                {products.length >= searchFrom ? (
                  <Field label="Find an item" value={search} onChangeText={setSearch} inputMode="search" autoCorrect={false} />
                ) : null}
                {found.length === 0 ? <ThemedText themeColor="textSecondary">No item has that in its name.</ThemedText> : null}
                {list('At home', found.filter(isHome))}
                {list('Not at home', found.filter((p) => !isHome(p)))}
              </>
            )
          }
          side={
            <Card list>
              <Row
                leading={<IconTile name="store" />}
                title="Stores"
                subtitle={data.stores.map((s) => s.name).join(', ') || 'Add the ones you go to'}
                href={`/household/${id}/groceries/stores`}
              />
            </Card>
          }
        />
      ) : null}
    </Screen>
  );
}
