import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';

import { splitBill } from '../../src/lib/money.ts';
import { createTestDb, type Row, type TestDb } from './harness.ts';

let t: TestDb;
let home: string;
let aldi: string;
let lidl: string;
let rice: string;
const users: Record<string, string> = {}; // name -> user id
const people: Record<string, string> = {}; // name -> person in Home's books

const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await t.as(users[user], `select ${sql} as v`, params)).rows[0].v;
const groceries = (user = 'asha'): Promise<Row> => call(user, 'public.household_groceries($1)', [home]);
const product = async (name = 'Rice') => (await groceries()).products.find((p: Row) => p.name === name);
const stock = async (name = 'Rice') => (await product(name)).stock;
const history = (user = 'asha', id = rice): Promise<Row[]> => call(user, 'public.product_history($1)', [id]);
const detail = (id: string): Promise<Row> => call('asha', 'public.expense_detail($1)', [id]);

type Line = { name?: string; price?: string; discount?: string } & Row;

/** Saves a grocery bill. By default: 5 kg of rice for 11.25 from Aldi, bought and paid by Ben, put in stock. */
function shop(user: string, lines: Line[] = [{}], extra: Row = {}, id: string = randomUUID(), version: number | null = null) {
  const items = lines.map((line) => ({
    name: 'Basmati 5kg', price: '11.25', discount: '0', people: [people.asha, people.ben],
    product: rice, quantity: '5', bought_by: people.ben, ...line,
  }));
  const split = splitBill({ items, billDiscount: '0', tax: '0', tip: '0' }, 'EUR', [people.ben]);
  const body = {
    title: 'Aldi', spent_on: '2026-12-01', bill_discount: '0', tax: '0', tip: '0', store: aldi, stocked: true, items,
    payers: [{ person: people.ben, amount: split.total }], shares: split.shares, ...extra,
  };
  return call(user, 'public.save_expense($1, $2, $3::jsonb, $4)', [home, id, JSON.stringify(body), version]).then(() => id);
}
const addPrice = (user: string, store: string, price: string, quantity: string, on: string, id: string = randomUUID()) =>
  call(user, 'public.add_price($1, $2, $3, $4, $5, $6)', [rice, id, store, price, quantity, on]).then(() => id);

before(async () => {
  t = await createTestDb();
});

// Asha is admin of Home; Ben and Cara are members; Dan is an outsider.
beforeEach(async () => {
  for (const name of ['asha', 'ben', 'cara', 'dan']) users[name] = await t.addUser(name);
  home = await call('asha', `public.create_household('Home', 'EUR', 'UTC')`);
  const code = await call('asha', 'public.create_invite($1)', [home]);
  for (const name of ['ben', 'cara']) await call(name, 'public.join_household($1)', [code]);
  for (const p of (await call('asha', 'public.household_money($1)', [home])).people) people[p.name] = p.id;
  aldi = await call('ben', `public.add_store($1, 'Aldi')`, [home]);
  lidl = await call('ben', `public.add_store($1, 'Lidl')`, [home]);
  rice = await call('ben', `public.add_product($1, 'Rice', 'kg')`, [home]);
});

describe('stores and items', () => {
  test('names are not repeated, whatever the capitals', async () => {
    await assert.rejects(call('cara', `public.add_store($1, ' aldi ')`, [home]), /store_exists/);
    await assert.rejects(call('cara', `public.add_product($1, 'RICE', 'kg')`, [home]), /item_exists/);
    await assert.rejects(call('ben', `public.rename_store($1, 'Lidl')`, [aldi]), /store_exists/);
  });

  test('whoever added one, or an admin, changes it; others cannot', async () => {
    for (const sql of [`public.rename_store($1, 'X')`, 'public.remove_store($1)']) {
      await assert.rejects(call('cara', sql, [aldi]), /not_yours/);
    }
    for (const sql of [`public.edit_product($1, 'X', 'kg')`, 'public.remove_product($1)']) {
      await assert.rejects(call('cara', sql, [rice]), /not_yours/);
    }
    await call('ben', `public.rename_store($1, 'Aldi Süd')`, [aldi]);
    await call('asha', `public.edit_product($1, 'Basmati rice', 'kg')`, [rice]);
    assert.ok(await product('Basmati rice'));
  });

  test('outsiders see and change nothing', async () => {
    await shop('ben');
    await addPrice('ben', lidl, '2.50', '1', '2026-12-02');
    assert.deepEqual(await groceries('dan'), { stores: [], products: [], known: [] });
    assert.deepEqual(await history('dan'), []);
    for (const table of ['stores', 'products', 'store_prices']) {
      assert.equal((await t.as(users.dan, `select * from public.${table}`)).rows.length, 0);
      await assert.rejects(t.as(users.ben, `delete from public.${table}`), /permission denied/);
      await assert.rejects(t.asAnon(`select * from public.${table}`), /permission denied/);
    }
    await assert.rejects(call('dan', `public.add_store($1, 'X')`, [home]), /not_allowed/);
    await assert.rejects(call('dan', `public.add_product($1, 'X', 'kg')`, [home]), /not_allowed/);
    await assert.rejects(call('dan', `public.set_stock($1, '1')`, [rice]), /unknown_item/);
    await assert.rejects(call('dan', `public.use_stock($1, '1')`, [rice]), /unknown_item/);
    await assert.rejects(addPrice('dan', aldi, '1', '1', '2026-12-01'), /not_allowed/);
    await assert.rejects(call('dan', 'public.remove_store($1)', [aldi]), /not_yours/);
    await assert.rejects(call('dan', 'public.remove_store($1)', [randomUUID()]), /not_yours/);
  });

  test('the unit is fixed once something is counted in it', async () => {
    await call('ben', `public.edit_product($1, 'Rice', 'piece')`, [rice]);
    await call('ben', `public.edit_product($1, 'Rice', 'kg')`, [rice]);
    await addPrice('ben', aldi, '2', '1', '2026-12-01');
    await assert.rejects(call('ben', `public.edit_product($1, 'Rice', 'piece')`, [rice]), /unit_locked/);
  });
});

describe('stock at home', () => {
  test('a bill adds to it, exactly', async () => {
    await call('cara', `public.set_stock($1, '0.1')`, [rice]);
    await shop('ben', [{ quantity: '0.2' }, { quantity: '0.532' }]);
    assert.equal(await stock(), '0.832');
  });

  test('it cannot go below nothing, or be nonsense', async () => {
    await call('cara', `public.set_stock($1, '2')`, [rice]);
    await call('ben', `public.use_stock($1, '0.5')`, [rice]);
    assert.equal(await stock(), '1.5');
    await call('ben', `public.use_stock($1, '9')`, [rice]);
    assert.equal(await stock(), '0');
    for (const bad of ['-1', 'NaN', 'Infinity']) {
      await assert.rejects(call('ben', 'public.set_stock($1, $2)', [rice, bad]));
      await assert.rejects(call('ben', 'public.use_stock($1, $2)', [rice, bad]));
    }
  });

  test('editing a bill moves only the difference', async () => {
    const id = await shop('ben');
    await call('cara', `public.use_stock($1, '5')`, [rice]);
    await shop('ben', [{}], { note: 'New note' }, id, 1);
    assert.equal(await stock(), '0'); // eaten rice does not come back
    await shop('ben', [{ quantity: '6' }], {}, id, 2);
    assert.equal(await stock(), '1');
    await shop('ben', [{ quantity: '6' }], { stocked: false }, id, 3);
    assert.equal(await stock(), '0');
  });

  test('a retried save counts once', async () => {
    const id = await shop('ben');
    await shop('ben', [{}], {}, id);
    assert.equal(await stock(), '5');
  });

  test('deleting a bill takes its items out again', async () => {
    await call('cara', `public.set_stock($1, '1')`, [rice]);
    const id = await shop('ben');
    await call('ben', 'public.delete_expense($1)', [id]);
    assert.equal(await stock(), '1');
  });

  test('a bill can leave it alone', async () => {
    await shop('ben', [{}], { stocked: false });
    assert.equal(await stock(), '0');
    assert.equal((await history()).length, 1); // the price still counts
  });
});

describe('grocery bills', () => {
  test('remember the store, and who bought each item apart from who shares and pays', async () => {
    const id = await shop('ben', [{ people: [people.asha] }, { name: 'Bag', product: null, quantity: null, bought_by: people.cara }]);
    const saved = await detail(id);
    assert.equal(saved.store, aldi);
    assert.equal(saved.stocked, true);
    assert.deepEqual(saved.items.map((i: Row) => [i.product, i.quantity, i.bought_by]), [[rice, '5', people.ben], [null, null, people.cara]]);
    assert.deepEqual(saved.payers.map((p: Row) => p.person), [people.ben]);
  });

  test('new items are created with the bill, and shared by lines with the same name', async () => {
    const milk = { name: 'Milk', product: null, new_product: { name: 'Milk', unit: 'l' }, quantity: '1' };
    await shop('cara', [milk, { ...milk, new_product: { name: ' milk ', unit: 'l' } }]);
    assert.equal(await stock('Milk'), '2');
    assert.equal((await groceries()).products.length, 2);
  });

  test('a new item counted differently from the existing one is refused, and nothing is saved', async () => {
    const wrong = { product: null, new_product: { name: 'Rice', unit: 'piece' } };
    await assert.rejects(shop('ben', [wrong]), /unit_mismatch/);
    assert.equal((await call('ben', 'public.household_expenses($1)', [home])).length, 0);
  });

  test('stores, items and buyers from another household are refused', async () => {
    const other = await call('dan', `public.create_household('Other', 'EUR', 'UTC')`);
    const store = await call('dan', `public.add_store($1, 'Theirs')`, [other]);
    const item = await call('dan', `public.add_product($1, 'Theirs', 'kg')`, [other]);
    const person = (await call('dan', 'public.household_money($1)', [other])).people[0].id;
    await assert.rejects(shop('ben', [{}], { store }), /unknown_store/);
    await assert.rejects(shop('ben', [{ product: item }]), /unknown_item/);
    await assert.rejects(shop('ben', [{ bought_by: person }]), /unknown_person/);
    await assert.rejects(addPrice('ben', store, '1', '1', '2026-12-01'), /unknown_store/);
  });

  test('amounts must be more than nothing', async () => {
    for (const quantity of ['0', '-1', 'NaN']) await assert.rejects(shop('ben', [{ quantity }]));
  });

  test("a receipt's own wording is recognised next time", async () => {
    await shop('ben', [{ name: 'BASMATI 5KG' }]);
    assert.deepEqual((await groceries('cara')).known, [{ name: 'basmati 5kg', product: rice, quantity: '5' }]);
  });

  test('removing a store or an item keeps the bill', async () => {
    const id = await shop('ben');
    await call('asha', 'public.remove_store($1)', [aldi]);
    await call('asha', 'public.remove_product($1)', [rice]);
    const saved = await detail(id);
    assert.deepEqual([saved.store, saved.items[0].product, saved.total], [null, null, '11.25']);
    await call('ben', 'public.delete_expense($1)', [id]);
  });

  test('expenses that are not shopping work as before', async () => {
    const plain = { product: undefined, quantity: undefined, bought_by: undefined };
    const id = await shop('ben', [plain], { store: undefined, stocked: undefined });
    const saved = await detail(id);
    assert.deepEqual([saved.store, saved.stocked, saved.items[0].quantity], [null, false, null]);
  });

  test('somebody outside the household cannot save one', async () => {
    await assert.rejects(shop('dan'), /not_allowed/);
  });
});

describe('prices per store', () => {
  test('the latest one of each store is compared, as written on the shelf', async () => {
    await shop('ben', [{ price: '12.50' }], { spent_on: '2026-11-01' });
    await shop('ben', [{ price: '11.25', discount: '1.00' }]);
    await addPrice('cara', lidl, '2.50', '1', '2026-12-02');
    const { prices } = await product();
    assert.deepEqual(prices.find((p: Row) => p.store === aldi), { store: aldi, price: '11.25', quantity: '5', on: '2026-12-01' });
    assert.deepEqual(prices.find((p: Row) => p.store === lidl), { store: lidl, price: '2.50', quantity: '1', on: '2026-12-02' });
  });

  test('correcting or deleting a bill corrects its price', async () => {
    const id = await shop('ben');
    await shop('ben', [{ price: '10.00' }], { store: lidl }, id, 1);
    assert.deepEqual((await product()).prices.map((p: Row) => [p.store, p.price]), [[lidl, '10.00']]);
    await call('ben', 'public.delete_expense($1)', [id]);
    assert.deepEqual((await product()).prices, []);
  });

  test('free items and bills without a store are not compared', async () => {
    await shop('ben', [{ price: '0' }, { name: 'Other', price: '1', product: null, quantity: null }]);
    await shop('ben', [{}], { store: null });
    assert.deepEqual((await product()).prices, []);
    assert.equal((await history()).length, 2);
  });

  test('past prices say where they came from, newest first', async () => {
    const expense = await shop('ben', [{ discount: '1.00' }]);
    const id = await addPrice('cara', lidl, '2.50', '1', '2026-12-02');
    const [seen, bought] = await history('ben');
    assert.deepEqual([seen.id, seen.expense, seen.createdBy], [id, null, users.cara]);
    assert.deepEqual([bought.id, bought.expense, bought.discount, bought.boughtBy], [null, expense, '1.00', people.ben]);
  });

  test('a retried price is added once, and only its owner or an admin removes it', async () => {
    const id = await addPrice('cara', lidl, '2.50', '1', '2026-12-02');
    await addPrice('cara', lidl, '2.50', '1', '2026-12-02', id);
    assert.equal((await history()).length, 1);
    await assert.rejects(call('ben', 'public.remove_price($1)', [id]), /not_yours/);
    await call('cara', 'public.remove_price($1)', [id]);
    assert.equal((await history()).length, 0);
  });

  test('a price locks the currency, because amounts are never converted', async () => {
    await addPrice('cara', lidl, '2.50', '1', '2026-12-02');
    assert.equal((await call('asha', 'public.household_money($1)', [home])).currencyLocked, true);
    await assert.rejects(t.as(users.asha, `update public.households set currency = 'USD' where id = $1`, [home]), /currency_locked/);
  });

  test('nothing is free or empty when typed in by hand', async () => {
    await assert.rejects(addPrice('cara', lidl, '0', '1', '2026-12-02'));
    await assert.rejects(addPrice('cara', lidl, '1', '0', '2026-12-02'));
  });
});
