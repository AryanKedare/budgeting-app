import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AccountPicker } from '@/components/account-picker';
import { BillScanner } from '@/components/bill-scanner';
import { CategoryPicker } from '@/components/category-picker';
import { DateField } from '@/components/date-field';
import {
  ItemTracker,
  recognise,
  trackedFrom,
  trackedInput,
  trackedReady,
  untracked,
  type Tracked,
} from '@/components/item-tracker';
import { ShareList } from '@/components/people';
import { StorePicker } from '@/components/store-picker';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ChipRow, Columns, ErrorText, Field, Line } from '@/components/ui';
import { look, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { uploadBill, type PickedBill } from '@/lib/bills';
import { findCategory, type Category } from '@/lib/categories';
import { isDate, localDate } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { saveExpense, type ExpenseDetail, type Money } from '@/lib/expenses';
import { matchStore, type Groceries } from '@/lib/groceries';
import type { Household } from '@/lib/households';
import { add, amountHelp, compare, formatMoney, parseAmount, splitBill, subtract, type Split } from '@/lib/money';
import type { RecurringBill } from '@/lib/recurring';
import type { ScannedBill } from '@/lib/scan';

type ItemDraft = {
  key: string;
  name: string;
  price: string;
  discount: string;
  people: string[];
  buyer: string | null;
  tracked: Tracked;
};
type PayerDraft = { person: string; amount: string; account: string | null; accountName: string | null };

type Props = {
  household: Household;
  money: Money;
  categories: Category[];
  groceries: Groceries;
  me?: string;
  initial?: ExpenseDetail;
  /** The recurring bill a new expense pays. */
  bill?: RecurringBill;
  reload: () => Promise<void>;
  /** `photoFailed`: the expense is saved, but its scanned photo could not be attached. */
  onSaved: (id: string, photoFailed: boolean) => void;
};

const isZero = (amount: string) => compare(amount, '0') === 0;
/** Empty optional amounts count as zero; null means it cannot be read. */
const optional = (typed: string) => (typed.trim() ? parseAmount(typed) : '0');
/** Shows a saved amount for editing, leaving zero blank. */
const editable = (amount: string) => (isZero(amount) ? '' : amount);

export function ExpenseForm({ household, money, categories, groceries, me, initial, bill, reload, onSaved }: Props) {
  const { run, busy, error } = useAction();
  // Fixed for the life of the form, so tapping Save again after a lost reply cannot add a copy.
  const [id] = useState(() => initial?.id ?? randomUUID());

  // Past expenses can still include people who have since left.
  const involved = new Set(initial ? [...initial.shares, ...initial.payers].map((p) => p.person) : []);
  const people = money.people.filter((p) => p.active || involved.has(p.id));
  const everyone = money.people.filter((p) => p.active).map((p) => p.id);
  const mine = money.people.find((p) => p.userId === me)?.id ?? everyone[0];
  const nameOf = (person: string) => {
    const found = money.people.find((p) => p.id === person);
    return found?.userId === me ? 'You' : (found?.name ?? 'Someone');
  };
  const show = (amount: string) => formatMoney(amount, household.currency);

  // What a recurring bill says, leaving out anybody who has moved out since.
  const billPeople = bill?.people.filter((p) => everyone.includes(p)) ?? [];
  const sharers = billPeople.length > 0 ? billPeople : everyone;
  const billPayer = money.people.find((p) => p.id === bill?.payer && p.active);
  const billAccount = money.accounts.find((a) => a.id === bill?.account && a.ownerId === billPayer?.userId);

  const newItem = (): ItemDraft => ({
    key: randomUUID(),
    name: '',
    price: '',
    discount: '',
    people: sharers,
    buyer: null,
    tracked: untracked,
  });
  const [title, setTitle] = useState(initial?.title ?? bill?.title ?? '');
  const [category, setCategory] = useState(initial?.category ?? bill?.category ?? null);
  const [date, setDate] = useState(() => initial?.spent_on ?? localDate());
  const [note, setNote] = useState(initial?.note ?? '');
  const [items, setItems] = useState<ItemDraft[]>(
    () =>
      initial?.items.map((i) => ({
        key: randomUUID(),
        name: i.name,
        price: i.price,
        discount: editable(i.discount),
        people: i.people,
        buyer: i.bought_by,
        tracked: trackedFrom(i, groceries),
      })) ?? [
        { ...newItem(), price: bill?.amount ?? '' },
      ],
  );
  const [itemized, setItemized] = useState(
    Boolean(
      initial &&
        (initial.items.length > 1 ||
          initial.items[0].name !== initial.title ||
          initial.items[0].product ||
          !isZero(initial.items[0].discount)),
    ),
  );
  const [billDiscount, setBillDiscount] = useState(editable(initial?.bill_discount ?? '0'));
  const [tax, setTax] = useState(editable(initial?.tax ?? '0'));
  const [tip, setTip] = useState(editable(initial?.tip ?? '0'));
  const [payers, setPayers] = useState<PayerDraft[]>(
    initial?.payers.map((p) => ({
      person: p.person,
      amount: p.amount,
      account: p.account,
      accountName: p.account_name,
    })) ?? [{ person: billPayer?.id ?? mine, amount: '', account: billAccount?.id ?? null, accountName: null }],
  );

  // Shopping: which store, who bought what, and whether it goes to the stock at home.
  const [store, setStore] = useState(initial?.store ?? null);
  const [askStore, setAskStore] = useState(false);
  const isShopping =
    askStore ||
    store !== null ||
    findCategory(categories, category)?.group.icon === 'groceries' ||
    items.some((i) => i.tracked.product || i.tracked.newName !== null);
  const [stocked, setStocked] = useState(initial?.items.some((i) => i.product) ? initial.stocked : true);
  const buyers = new Set(initial?.items.map((i) => i.bought_by) ?? []);
  const [mixedBuyers, setMixedBuyers] = useState(buyers.size > 1);
  // Until somebody says otherwise, whoever pays for a new bill also did the shopping.
  const [shopper, setShopper] = useState<string | null | undefined>(
    initial && buyers.size === 1 ? initial.items[0].bought_by : initial ? null : undefined,
  );
  const mainShopper = shopper === undefined ? payers[0].person : shopper;
  const buyerOf = (item: ItemDraft) => (mixedBuyers ? item.buyer : mainShopper);
  const chooseStore = (next: string | null, name: string) => {
    setStore(next);
    if (next && !title.trim()) setTitle(name);
  };

  const [scan, setScan] = useState<{ bill: ScannedBill; photo: PickedBill }>();
  const [keepPhoto, setKeepPhoto] = useState(false); // only stored if somebody says so
  const fillFromScan = (bill: ScannedBill, photo: PickedBill) => {
    setScan({ bill, photo });
    if (!title.trim()) setTitle(bill.shop);
    if (bill.date) setDate(bill.date);
    const scannedStore = matchStore(groceries, bill.shop);
    if (scannedStore) setStore(scannedStore.id);
    setItems(
      bill.items.length > 0
        ? bill.items.map(({ amount, ...item }) => {
            const tracked = { ...untracked, ...amount };
            return { ...newItem(), ...item, tracked: { ...tracked, ...recognise(tracked, item.name, groceries) } };
          })
        : [newItem()],
    );
    setItemized(true);
    setBillDiscount(bill.billDiscount);
    setTax(bill.tax);
    setTip(bill.tip);
  };

  const changeItem = (key: string, change: Partial<ItemDraft>) =>
    setItems(items.map((i) => (i.key === key ? { ...i, ...change } : i)));
  const changeTracked = (item: ItemDraft, change: Partial<Tracked>) =>
    changeItem(item.key, { tracked: { ...item.tracked, ...change } });
  const chooseCategory = (next: string | null) => {
    setCategory(next);
    // Groceries and restaurants usually have items, so open the list while nothing is filled in yet.
    const only = items.length === 1 ? items[0] : undefined;
    if (!initial && !bill && only && !only.name.trim() && !only.price.trim()) {
      setItemized(Boolean(findCategory(categories, next)?.group.itemized));
    }
  };
  const changePayer = (index: number, change: Partial<PayerDraft>) =>
    setPayers(payers.map((p, i) => (i === index ? { ...p, ...change } : p)));

  // Work out the split as the person types, once every amount can be read.
  const amounts = {
    items: items.map((i) => ({ price: parseAmount(i.price), discount: optional(i.discount) })),
    billDiscount: optional(billDiscount),
    tax: optional(tax),
    tip: optional(tip),
  };
  let split: Split | undefined;
  let splitError: string | undefined;
  if (
    amounts.items.every((i) => i.price !== null && i.discount !== null) &&
    amounts.billDiscount !== null &&
    amounts.tax !== null &&
    amounts.tip !== null
  ) {
    try {
      split = splitBill(
        {
          items: items.map((item, i) => ({
            price: amounts.items[i].price!,
            discount: amounts.items[i].discount!,
            people: item.people,
          })),
          billDiscount: amounts.billDiscount,
          tax: amounts.tax,
          tip: amounts.tip,
        },
        household.currency,
        payers.map((p) => p.person),
      );
    } catch (e) {
      splitError = errorMessage(e);
    }
  }

  // A single payer paid everything; several payers each need an amount.
  const paid = payers.map((p) => (payers.length === 1 ? (split?.total ?? null) : parseAmount(p.amount)));
  const unpaid = split && paid.every((a) => a !== null) ? subtract(split.total, add(...(paid as string[]))) : undefined;
  const ready =
    split && unpaid && isZero(unpaid) && title.trim() && isDate(date) && (!itemized || items.every((i) => i.name.trim() && trackedReady(i.tracked, groceries)));

  const save = () =>
    run(async () => {
      if (!split) return;
      await saveExpense(
        household.id,
        id,
        {
          title: title.trim(),
          category,
          store,
          stocked: itemized && stocked && items.some((i) => trackedInput(i.tracked).quantity !== null),
          ...(bill && { recurring: bill.id, due: bill.next_due }),
          spent_on: date,
          note: note.trim(),
          bill_discount: amounts.billDiscount!,
          tax: amounts.tax!,
          tip: amounts.tip!,
          items: items.map((item, i) => ({
            name: itemized ? item.name.trim() : title.trim(),
            price: amounts.items[i].price!,
            discount: amounts.items[i].discount!,
            people: item.people,
            ...trackedInput(itemized ? item.tracked : untracked),
            bought_by: isShopping ? buyerOf(item) : null,
          })),
          payers: payers.map((p, i) => ({
            person: p.person,
            amount: paid[i]!,
            account: p.account,
            account_name: p.accountName,
          })),
          shares: split.shares,
        },
        initial?.version ?? null,
      );
      // The expense is safe by now, so a photo that fails must not look like a failed save.
      const photoFailed =
        scan && keepPhoto ? await uploadBill('household', household.id, id, scan.photo).then(() => false, () => true) : false;
      onSaved(id, photoFailed);
    });

  const peopleChips = (item: ItemDraft, label: string) => (
    <ChipRow label={label}>
      {people.map((p) => {
        const selected = item.people.includes(p.id);
        return (
          <Chip
            key={p.id}
            label={nameOf(p.id)}
            accessibilityLabel={`${label}: ${nameOf(p.id)}`}
            selected={selected}
            onPress={() =>
              changeItem(item.key, { people: selected ? item.people.filter((x) => x !== p.id) : [...item.people, p.id] })
            }
          />
        );
      })}
    </ChipRow>
  );

  const scanner = initial || bill ? null : (
    <BillScanner
      household={household.id}
      currency={household.currency}
      hasItems={items.some((i) => i.price.trim() || i.name.trim())}
      scanned={scan?.bill}
      attach={keepPhoto}
      onAttach={setKeepPhoto}
      onScan={fillFromScan}
    />
  );

  const details = (
    <Card>
      <Field label="What was it?" value={title} onChangeText={setTitle} placeholder="e.g. Dinner at Nonna" maxLength={120} />
      {itemized ? null : (
        <>
          <AmountField
            label={`Amount (${household.currency})`}
            value={items[0].price}
            onChange={(price) => changeItem(items[0].key, { price })}
            hint={bill && !bill.amount && bill.last ? `Last time it was ${show(bill.last.total)}.` : undefined}
          />
          {peopleChips(items[0], 'Split equally between')}
          <Button
            kind="secondary"
            label="Enter items one by one"
            onPress={() => {
              if (!items[0].name) changeItem(items[0].key, { name: title });
              setItemized(true);
            }}
          />
        </>
      )}
      <CategoryPicker
        household={household.id}
        categories={categories}
        value={category}
        onChange={chooseCategory}
        reload={reload}
      />
      {isShopping ? (
        <StorePicker
          household={household.id}
          label="Which store? (optional)"
          stores={groceries.stores}
          value={store}
          suggested={scan?.bill.shop}
          onChange={chooseStore}
          reload={reload}
        />
      ) : (
        <View style={styles.start}>
          <Button small kind="plain" icon="store" label="Add the store" onPress={() => setAskStore(true)} />
        </View>
      )}
      <DateField label="Date" value={date} onChange={setDate} />
    </Card>
  );

  const shoppers = isShopping && people.length > 1 && (
    <Card title="Who did the shopping?">
      <ChipRow label="Bought by">
        {people.map((p) => (
          <Chip
            key={p.id}
            label={nameOf(p.id)}
            accessibilityLabel={`Bought by: ${nameOf(p.id)}`}
            selected={!mixedBuyers && mainShopper === p.id}
            onPress={() => {
              setMixedBuyers(false);
              setShopper(p.id);
            }}
          />
        ))}
        {itemized && items.length > 1 ? (
          <Chip
            label="Different people"
            selected={mixedBuyers}
            onPress={() => {
              if (mixedBuyers) return;
              setItems(items.map((i) => ({ ...i, buyer: mainShopper })));
              setMixedBuyers(true);
            }}
          />
        ) : null}
      </ChipRow>
      {mixedBuyers ? (
        <ThemedText type="small" themeColor="textSecondary">
          Choose who bought each item in the list of items.
        </ThemedText>
      ) : null}
    </Card>
  );

  const itemCards = itemized ? (
    <Card title="Items">
      {items.map((item, i) => (
        <View key={item.key} style={styles.item}>
          <Field
            label={`Item ${i + 1}`}
            value={item.name}
            onChangeText={(name) =>
              changeItem(item.key, { name, tracked: { ...item.tracked, ...recognise(item.tracked, name, groceries) } })
            }
            maxLength={120}
          />
          <View style={styles.pair}>
            <AmountField
              label="Price"
              spoken={`Item ${i + 1} price`}
              value={item.price}
              onChange={(price) => changeItem(item.key, { price })}
            />
            <AmountField
              label="Discount"
              spoken={`Item ${i + 1} discount`}
              value={item.discount}
              onChange={(discount) => changeItem(item.key, { discount })}
            />
          </View>
          {isShopping ? (
            <ItemTracker
              groceries={groceries}
              spoken={`Item ${i + 1}`}
              name={item.name}
              item={item.tracked}
              onChange={(change) => changeTracked(item, change)}
            />
          ) : null}
          {peopleChips(item, `Item ${i + 1} shared by`)}
          {isShopping && mixedBuyers ? (
            <ChipRow label={`Item ${i + 1} bought by`}>
              {people.map((p) => (
                <Chip
                  key={p.id}
                  label={nameOf(p.id)}
                  accessibilityLabel={`Item ${i + 1} bought by: ${nameOf(p.id)}`}
                  selected={item.buyer === p.id}
                  onPress={() => changeItem(item.key, { buyer: p.id })}
                />
              ))}
            </ChipRow>
          ) : null}
          {items.length > 1 ? (
            <View style={styles.start}>
              <Button
                small
                kind="danger"
                label="Remove item"
                accessibilityLabel={`Remove item ${i + 1}`}
                onPress={() => setItems(items.filter((x) => x.key !== item.key))}
              />
            </View>
          ) : null}
        </View>
      ))}
      <Button kind="secondary" icon="add" label="Add item" onPress={() => setItems([...items, { ...newItem(), buyer: mainShopper }])} />
      {items.length === 1 ? (
        <Button
          kind="plain"
          label="Enter one amount instead"
          onPress={() => {
            changeItem(items[0].key, { discount: '', tracked: untracked });
            setMixedBuyers(false);
            setItemized(false);
          }}
        />
      ) : null}
      {isShopping && items.some((i) => trackedInput(i.tracked).quantity !== null) ? (
        <ChipRow label="Add these amounts to what is at home?">
          <Chip label="Yes" accessibilityLabel="Add to what is at home" selected={stocked} onPress={() => setStocked(true)} />
          <Chip label="No" accessibilityLabel="Do not add to what is at home" selected={!stocked} onPress={() => setStocked(false)} />
        </ChipRow>
      ) : null}
    </Card>
  ) : null;

  const extras = (
    <Card title="Whole bill">
      <AmountField label="Discount" spoken="Bill discount" value={billDiscount} onChange={setBillDiscount} />
      <View style={styles.pair}>
        <AmountField label="Tax" value={tax} onChange={setTax} />
        <AmountField label="Tip" value={tip} onChange={setTip} />
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        These are shared in proportion to what each person had. Leave tax empty if the prices already include it.
      </ThemedText>
    </Card>
  );

  const paidBy = (
    <Card title="Who paid?">
      {payers.map((payer, i) => (
        <View key={i} style={styles.item}>
          <ChipRow label={payers.length > 1 ? `Payer ${i + 1}` : 'Paid by'}>
            {people
              .filter((p) => p.id === payer.person || !payers.some((other) => other.person === p.id))
              .map((p) => (
                <Chip
                  key={p.id}
                  label={nameOf(p.id)}
                  accessibilityLabel={`${payers.length > 1 ? `Payer ${i + 1}` : 'Paid by'}: ${nameOf(p.id)}`}
                  selected={payer.person === p.id}
                  onPress={() => {
                    if (p.id !== payer.person) changePayer(i, { person: p.id, account: null, accountName: null });
                  }}
                />
              ))}
          </ChipRow>
          {payers.length > 1 ? (
            <AmountField
              label={`${nameOf(payer.person)} paid`}
              value={payer.amount}
              onChange={(amount) => changePayer(i, { amount })}
            />
          ) : null}
          <AccountPicker
            key={payer.person}
            money={money}
            me={me}
            payer={money.people.find((p) => p.id === payer.person)}
            account={payer.account}
            keptName={payer.accountName}
            onChange={(account) => changePayer(i, { account, accountName: null })}
            reload={reload}
          />
          {payers.length > 1 ? (
            <View style={styles.start}>
              <Button
                small
                kind="danger"
                label="Remove payer"
                accessibilityLabel={`Remove payer ${i + 1}`}
                onPress={() => setPayers(payers.filter((_, x) => x !== i))}
              />
            </View>
          ) : null}
        </View>
      ))}
      {payers.length < people.length ? (
        <Button
          kind="secondary"
          label="Somebody else paid too"
          onPress={() => {
            const next = people.find((p) => !payers.some((x) => x.person === p.id));
            if (next) setPayers([...payers, { person: next.id, amount: '', account: null, accountName: null }]);
          }}
        />
      ) : null}
      {unpaid && !isZero(unpaid) ? (
        <ErrorText>
          {unpaid.startsWith('-')
            ? `That is ${show(unpaid.slice(1))} more than the total.`
            : `${show(unpaid)} of the total is still unpaid.`}
        </ErrorText>
      ) : null}
    </Card>
  );

  const printed = scan?.bill.total;
  const noPrice = itemized ? items.flatMap((i, n) => (i.price.trim() ? [] : [i.name.trim() || `item ${n + 1}`])) : [];
  const waiting = noPrice.length > 0 ? `Add a price for ${noPrice.join(', ')}.` : 'Enter the amounts to see who owes what.';

  const summary = (
    <Card title="The split">
      {split ? (
        <>
          <Line strong label="Total" value={show(split.total)} />
          <ShareList money={money} shares={split.shares} nameOf={nameOf} show={show} />
          {split.extra.length > 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {`This total does not divide evenly. The last bit is paid by ${split.extra
                .map((p) => (nameOf(p) === 'You' ? 'you' : nameOf(p)))
                .join(' and ')}, so nothing is rounded away.`}
            </ThemedText>
          ) : null}
        </>
      ) : (
        <ThemedText themeColor="textSecondary">{splitError ?? waiting}</ThemedText>
      )}
      {scan && split ? (
        printed === undefined ? (
          <ErrorText>The total could not be read off the bill, so compare it with the total here.</ErrorText>
        ) : compare(split.total, printed) === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            This matches the total printed on the bill.
          </ThemedText>
        ) : (
          <ErrorText>{`The bill says ${show(printed)}. Check the items, discounts and tax against it.`}</ErrorText>
        )
      ) : null}
      <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={1000} multiline style={styles.note} />
      <ErrorText>{error}</ErrorText>
      <Button label={initial ? 'Save changes' : 'Save expense'} onPress={save} busy={busy} disabled={!ready} />
    </Card>
  );

  return (
    <Columns
      main={
        <>
          {scanner}
          {details}
          {itemCards}
          {extras}
        </>
      }
      side={
        <>
          {paidBy}
          {shoppers}
          {summary}
        </>
      }
    />
  );
}

type AmountFieldProps = {
  label: string;
  spoken?: string;
  hint?: string;
  placeholder?: string;
  value: string;
  onChange: (typed: string) => void;
};

export function AmountField({ label, spoken, hint, placeholder = '0.00', value, onChange }: AmountFieldProps) {
  return (
    <View style={styles.amount}>
      <Field
        label={label}
        accessibilityLabel={spoken ?? label}
        hint={hint}
        value={value}
        onChangeText={onChange}
        error={value.trim() && parseAmount(value) === null ? amountHelp : undefined}
        keyboardType="decimal-pad"
        placeholder={placeholder}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  item: { gap: Spacing.three, paddingBottom: Spacing.two },
  start: { alignItems: 'flex-start' },
  pair: { flexDirection: 'row', gap: Spacing.two },
  amount: { flexGrow: 1, flexShrink: 1 },
  note: { minHeight: 88, paddingTop: look === 'android' ? 26 : 12, textAlignVertical: 'top' },
});
