import { randomUUID } from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirm } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { AmountField } from '@/components/expense-form';
import { NoHousehold } from '@/components/no-household';
import { QuantityField } from '@/components/quantity-field';
import { StorePicker } from '@/components/store-picker';
import { ThemedText } from '@/components/themed-text';
import { Actions, Button, Card, Chip, ChipRow, Columns, Empty, ErrorText, Field, Loading, Row, rowPadding, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import { isDate, localDate, showDate } from '@/lib/dates';
import { getMoney } from '@/lib/expenses';
import {
  addPrice,
  cheapestFirst,
  editProduct,
  getGroceries,
  getHistory,
  removePrice,
  removeProduct,
  setStock,
  takeFromStock,
  type PastPrice,
  type Product,
  type Store,
} from '@/lib/groceries';
import { useHouseholdId } from '@/lib/household-id';
import { compare, formatMoney, parseAmount } from '@/lib/money';
import { useSession } from '@/lib/session';
import {
  comparePriced,
  parseQuantity,
  perUnit,
  showPerUnit,
  showQuantity,
  unitNames,
  type Priced,
  type TypedUnit,
  type Unit,
} from '@/lib/units';

type Reload = { reload: () => Promise<void> };

export default function ItemScreen() {
  const id = useHouseholdId();
  const { product: productId } = useLocalSearchParams<{ product: string }>();
  const { households, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const wide = useWide();
  const load = useCallback(async () => {
    const [groceries, history, money] = await Promise.all([getGroceries(id), getHistory(productId), getMoney(id)]);
    return { product: groceries.products.find((p) => p.id === productId), stores: groceries.stores, history, money };
  }, [id, productId]);
  const { data, error, reload } = useLoader(load);
  const removing = useAction();

  if (!household) return <NoHousehold reload={reload} />;
  if (!data) return <Screen>{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;
  const { product, stores, history, money } = data;
  const back = () => router.dismissTo(`/household/${id}/groceries`);
  if (!product) {
    return (
      <Screen>
        <Empty art="milk" title="Item not found" action={{ label: 'See all items', icon: 'groceries', onPress: back }}>
          This item has been removed.
        </Empty>
      </Screen>
    );
  }

  const me = session?.user.id;
  const mayChange = (createdBy: string | null) => household.role === 'admin' || createdBy === me;
  const show = (amount: string) => formatMoney(amount, household.currency);
  const each = (p: Priced) => showPerUnit(p, product.unit, household.currency);
  const pack = (p: Priced) => `${show(p.price)} for ${showQuantity(p.quantity, product.unit)}`;
  const storeName = (store: string | null) => stores.find((s) => s.id === store)?.name;
  const buyer = (person: string) => {
    const found = money.people.find((p) => p.id === person);
    return found?.userId === me ? 'you' : (found?.name ?? 'someone');
  };

  const prices = cheapestFirst(product.prices);
  const isCheapest = (p: Priced) => prices.length > 1 && comparePriced(p, prices[0]) === 0;
  const uneven = [...prices, ...history].some((p) => !perUnit(p, household.currency).exact);

  const forget = async (price: PastPrice) => {
    if (!(await confirm('Remove this price?', `${pack(price)}, ${showDate(price.on)}.`, 'Remove'))) return;
    await removing.run(async () => {
      await removePrice(price.id!);
      await reload();
    });
  };
  const edit = mayChange(product.createdBy) ? <EditItem product={product} reload={reload} onRemoved={back} /> : null;

  return (
    <Screen onRefresh={reload} narrow={!wide}>
      <Stack.Screen options={{ title: product.name }} />
      <ErrorText>{error}</ErrorText>
      <Columns
        sideFirst
        side={
          <>
            <Stock key={product.unit} product={product} reload={reload} />
            {wide ? edit : null}
          </>
        }
        main={
          <>
            {prices.length > 0 ? (
              <Card title="Prices by store" list>
                {prices.map((p) => (
                  <Row
                    key={p.store}
                    title={storeName(p.store) ?? 'Store'}
                    value={each(p)}
                    subtitle={`${pack(p)} · ${showDate(p.on)}`}
                    note={isCheapest(p) ? 'Cheapest' : undefined}
                  />
                ))}
              </Card>
            ) : null}
            <AddPrice household={id} currency={household.currency} product={product} stores={stores} reload={reload} />
            {history.length > 0 ? (
              <Card title="Past prices" list>
                {history.map((p, i) => (
                  <View key={p.id ?? `${p.expense}-${i}`}>
                    <Row
                      title={pack(p)}
                      value={each(p)}
                      subtitle={[
                        showDate(p.on),
                        storeName(p.store) ?? 'no store',
                        p.boughtBy ? `bought by ${buyer(p.boughtBy)}` : p.id ? 'added by hand' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      note={compare(p.discount, '0') > 0 ? `${show(p.discount)} off` : undefined}
                      href={p.expense ? `/household/${id}/expense/${p.expense}` : undefined}
                    />
                    {p.id && mayChange(p.createdBy) ? (
                      <View style={styles.underRow}>
                        <Button
                          small
                          kind="danger"
                          label="Remove"
                          accessibilityLabel={`Remove the price of ${pack(p)}`}
                          onPress={() => forget(p)}
                          disabled={removing.busy}
                        />
                      </View>
                    ) : null}
                  </View>
                ))}
              </Card>
            ) : null}
            <ErrorText>{removing.error}</ErrorText>
            {history.length > 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                {`Stores are compared by their latest normal price, before discounts.${
                  uneven ? ' ≈ marks a price that cannot be written out in full, but the comparison is still exact.' : ''
                }`}
              </ThemedText>
            ) : null}
            {wide ? null : edit}
          </>
        }
      />
    </Screen>
  );
}

function Stock({ product, reload }: Reload & { product: Product }) {
  const { run, busy, error } = useAction();
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState<TypedUnit>(product.unit);
  const typed = parseQuantity(amount, unit);
  const some = compare(product.stock, '0') > 0;
  const change = (work: () => Promise<unknown>) =>
    run(async () => {
      await work();
      await reload();
      setAmount('');
    });

  return (
    <Card>
      <View>
        <ThemedText type="figure">{some ? showQuantity(product.stock, product.unit) : 'None left'}</ThemedText>
        <ThemedText themeColor="textSecondary">at home</ThemedText>
      </View>
      {some ? (
        <View style={styles.buttons}>
          {product.unit === 'piece' ? (
            <Button small label="Used one" onPress={() => change(() => takeFromStock(product.id, '1'))} disabled={busy} />
          ) : null}
          <Button small kind="secondary" label="All used up" onPress={() => change(() => setStock(product.id, '0'))} disabled={busy} />
        </View>
      ) : null}
      <QuantityField
        label="Amount"
        value={amount}
        unit={unit}
        onChange={(text, u) => {
          setAmount(text);
          setUnit(u);
        }}
      />
      <View style={styles.buttons}>
        {some ? (
          <Button
            small
            kind="secondary"
            label="Used this much"
            onPress={() => change(() => takeFromStock(product.id, typed!))}
            disabled={busy || !typed}
          />
        ) : null}
        <Button
          small
          kind="secondary"
          label="We have this much"
          onPress={() => change(() => setStock(product.id, typed!))}
          disabled={busy || !typed}
        />
      </View>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

type AddPriceProps = Reload & { household: string; currency: string; product: Product; stores: Store[] };
const blankPrice = (unit: Unit) => ({
  id: randomUUID(),
  store: null as string | null,
  price: '',
  amount: '',
  unit: unit as TypedUnit,
  on: localDate(),
});

/** For a price seen on a shelf. Bought items bring theirs along from the bill. */
function AddPrice({ household, currency, product, stores, reload }: AddPriceProps) {
  const { run, busy, error } = useAction();
  const [draft, setDraft] = useState<ReturnType<typeof blankPrice>>();
  if (!draft) {
    return <Button kind="secondary" icon="add" label="Add a price" onPress={() => setDraft(blankPrice(product.unit))} />;
  }
  const price = parseAmount(draft.price);
  const quantity = parseQuantity(draft.amount, draft.unit);
  const ready = draft.store && price && compare(price, '0') > 0 && quantity && isDate(draft.on);
  const save = () =>
    run(async () => {
      if (!ready) return;
      await addPrice(draft.id, product.id, { store: draft.store!, price, quantity, on: draft.on });
      await reload();
      setDraft(undefined);
    });

  return (
    <Card title="Add a price">
      <StorePicker
        household={household}
        label="Which store?"
        stores={stores}
        value={draft.store}
        onChange={(store) => setDraft({ ...draft, store })}
        reload={reload}
      />
      <AmountField label={`Price (${currency})`} value={draft.price} onChange={(typed) => setDraft({ ...draft, price: typed })} />
      <QuantityField
        label="For how much?"
        value={draft.amount}
        unit={draft.unit}
        onChange={(amount, unit) => setDraft({ ...draft, amount, unit })}
      />
      {ready ? (
        <ThemedText themeColor="textSecondary">{`That is ${showPerUnit({ price, quantity }, product.unit, currency)}.`}</ThemedText>
      ) : null}
      <DateField label="Date" value={draft.on} onChange={(on) => setDraft({ ...draft, on })} />
      <ErrorText>{error}</ErrorText>
      <Button label="Save price" onPress={save} busy={busy} disabled={!ready} />
      <Button kind="plain" label="Cancel" onPress={() => setDraft(undefined)} disabled={busy} />
    </Card>
  );
}

function EditItem({ product, reload, onRemoved }: Reload & { product: Product; onRemoved: () => void }) {
  const { run, busy, error } = useAction();
  const removing = useAction();
  const [name, setName] = useState<string>();
  const [unit, setUnit] = useState<Unit>(product.unit);
  const save = () =>
    run(async () => {
      await editProduct(product.id, name!.trim(), unit);
      await reload();
      setName(undefined);
    });
  const remove = async () => {
    const ok = await confirm(
      `Remove ${product.name}?`,
      'Its stock and the prices added by hand are deleted. Bills it was on stay as they are.',
      'Remove',
    );
    if (!ok) return;
    await removing.run(async () => {
      await removeProduct(product.id);
      onRemoved();
    });
  };

  if (name === undefined) {
    return (
      <>
        <ErrorText>{removing.error}</ErrorText>
        <Actions>
          <Button
            kind="secondary"
            label="Edit item"
            onPress={() => {
              setName(product.name);
              setUnit(product.unit);
            }}
            disabled={removing.busy}
          />
          <Button kind="danger" label="Remove item" onPress={remove} busy={removing.busy} />
        </Actions>
      </>
    );
  }
  return (
    <Card title="Edit item">
      <Field label="Name" value={name} onChangeText={setName} maxLength={60} />
      <ChipRow label="Counted by">
        {(Object.keys(unitNames) as Unit[]).map((u) => (
          <Chip key={u} label={unitNames[u]} selected={unit === u} onPress={() => setUnit(u)} />
        ))}
      </ChipRow>
      <ErrorText>{error}</ErrorText>
      <Button label="Save changes" onPress={save} busy={busy} disabled={!name.trim()} />
      <Button kind="plain" label="Cancel" onPress={() => setName(undefined)} disabled={busy} />
    </Card>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  underRow: { flexDirection: 'row', paddingHorizontal: rowPadding, paddingBottom: 12 },
});
