import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';

import { splitBill } from '../../src/lib/money.ts';
import { createTestDb, type Row, type TestDb } from './harness.ts';

let t: TestDb;
let home: string;
const users: Record<string, string> = {}; // name -> user id
const people: Record<string, string> = {}; // name -> person in Home's books

const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await t.as(users[user], `select ${sql} as v`, params)).rows[0].v;
const categories = (user = 'asha'): Promise<Row[]> => call(user, 'public.household_categories($1)', [home]);
const category = async (name: string) => (await categories()).find((c) => c.name === name)!.id as string;
const bills = (user = 'asha'): Promise<Row[]> => call(user, 'public.household_bills($1)', [home]);
const expenses = (user: string, inCategory: string | null = null): Promise<Row[]> =>
  call(user, 'public.household_expenses($1, 0, $2)', [home, inCategory]);

function saveExpense(user: string, extra: Row = {}, id: string = randomUUID(), version: number | null = null) {
  const who = [people.asha, people.ben];
  const items = [{ name: 'Bill', price: '39.99', discount: '0', people: who }];
  const split = splitBill({ items, billDiscount: '0', tax: '0', tip: '0' }, 'EUR', [people.asha]);
  const body = {
    title: 'Bill', spent_on: '2026-01-31', bill_discount: '0', tax: '0', tip: '0', items,
    payers: [{ person: people.asha, amount: split.total }], shares: split.shares, ...extra,
  };
  return call(user, 'public.save_expense($1, $2, $3::jsonb, $4)', [home, id, JSON.stringify(body), version]).then(() => id);
}

const wifi = { title: 'Wi-Fi', amount: '39.99', every: 1, unit: 'month', next_due: '2026-01-31', people: [] };
const saveBill = (user: string, bill: Row = {}, id: string = randomUUID()) =>
  call(user, 'public.save_recurring_bill($1, $2, $3::jsonb)', [home, id, JSON.stringify({ ...wifi, ...bill })]).then(() => id);
const due = async () => (await bills())[0].next_due;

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
});

describe('categories', () => {
  test('a new household starts with groups and subcategories', async () => {
    const all = await categories('ben');
    const homeBills = all.find((c) => c.name === 'Home bills')!;
    assert.equal(homeBills.parent, null);
    assert.deepEqual(all.filter((c) => c.parent === homeBills.id).slice(0, 3).map((c) => c.name), ['Rent', 'Electricity', 'Wi-Fi']);
    assert.equal(all.find((c) => c.name === 'Restaurant')!.itemized, true);
  });

  test('members add them, but only admins rename or remove', async () => {
    const id = await call('ben', 'public.add_category($1, $2, $3)', [home, 'Internet TV', await category('Home bills')]);
    await assert.rejects(call('ben', 'public.rename_category($1, $2)', [id, 'TV']), /not_admin/);
    await assert.rejects(call('ben', 'public.remove_category($1)', [id]), /not_admin/);
    await call('asha', 'public.rename_category($1, $2)', [id, 'TV']);
    assert.equal(await category('TV'), id);
  });

  test('there are two levels and no duplicate names', async () => {
    await assert.rejects(call('asha', 'public.add_category($1, $2, $3)', [home, 'Deeper', await category('Rent')]), /unknown_category/);
    await assert.rejects(call('asha', 'public.add_category($1, $2)', [home, ' groceries ']), /category_exists/);
  });

  test('filtering by a group includes its subcategories', async () => {
    await saveExpense('ben', { category: await category('Electricity') });
    await saveExpense('ben', { category: await category('Home bills') });
    await saveExpense('ben', { category: await category('Coffee') });
    await saveExpense('ben');
    assert.equal((await expenses('cara')).length, 4);
    assert.equal((await expenses('cara', await category('Home bills'))).length, 2);
    assert.equal((await expenses('cara', await category('Electricity'))).length, 1);
  });

  test('removing a subcategory moves its expenses up; removing a group keeps them', async () => {
    const id = await saveExpense('ben', { category: await category('Electricity') });
    const group = await category('Home bills');
    await call('asha', 'public.remove_category($1)', [await category('Electricity')]);
    assert.equal((await call('ben', 'public.expense_detail($1)', [id])).category, group);
    await call('asha', 'public.remove_category($1)', [group]);
    assert.equal((await call('ben', 'public.expense_detail($1)', [id])).category, null);
  });

  test('one from another household is refused, and nothing is saved', async () => {
    const other = await call('dan', `public.create_household('Other', 'EUR', 'UTC')`);
    const theirs = (await call('dan', 'public.household_categories($1)', [other]))[0].id;
    await assert.rejects(saveExpense('ben', { category: theirs }), /unknown_category/);
    await assert.rejects(saveBill('ben', { category: theirs }), /unknown_category/);
    assert.equal((await expenses('ben')).length, 0);
  });
});

describe('recurring bills', () => {
  test('a month-end bill keeps to the end of the month', async () => {
    const id = await saveBill('ben');
    const seen = [];
    for (let i = 0; i < 4; i++) {
      seen.push(await due());
      await saveExpense('ben', { recurring: id, due: seen[i] });
    }
    assert.deepEqual(seen, ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });

  test('weeks and years work too', async () => {
    const id = await saveBill('ben', { every: 2, unit: 'week' });
    await call('ben', 'public.skip_recurring_bill($1, $2)', [id, '2026-01-31']);
    assert.equal(await due(), '2026-02-14');
    await saveBill('ben', { every: 1, unit: 'year', next_due: '2028-02-29' }, id);
    await call('ben', 'public.skip_recurring_bill($1, $2)', [id, '2028-02-29']);
    assert.equal(await due(), '2029-02-28');
  });

  test('the same bill cannot be recorded or skipped twice', async () => {
    const id = await saveBill('ben');
    await saveExpense('asha', { recurring: id, due: '2026-01-31' });
    await assert.rejects(saveExpense('cara', { recurring: id, due: '2026-01-31' }), /bill_already_recorded/);
    await assert.rejects(call('ben', 'public.skip_recurring_bill($1, $2)', [id, '2026-01-31']), /bill_already_recorded/);
    assert.equal((await expenses('asha')).length, 1);
  });

  test('retrying a save, or editing it, does not move the bill on again', async () => {
    const id = await saveBill('ben');
    const expense = await saveExpense('ben', { recurring: id, due: '2026-01-31' });
    await saveExpense('ben', { recurring: id, due: '2026-01-31' }, expense);
    await saveExpense('ben', { recurring: id, due: '2026-02-28' }, expense, 2);
    assert.equal(await due(), '2026-02-28');
  });

  test('deleting the latest payment makes the bill due again', async () => {
    const id = await saveBill('ben');
    const first = await saveExpense('ben', { recurring: id, due: '2026-01-31' });
    const second = await saveExpense('ben', { recurring: id, due: '2026-02-28' });
    await call('ben', 'public.delete_expense($1)', [first]);
    assert.equal(await due(), '2026-03-31');
    await call('ben', 'public.delete_expense($1)', [second]);
    assert.equal(await due(), '2026-02-28');
  });

  test('shows the last amount paid, exactly', async () => {
    const id = await saveBill('ben', { amount: null });
    await saveExpense('ben', { recurring: id, due: '2026-01-31' });
    const [bill] = await bills('cara');
    assert.equal(bill.amount, null);
    assert.equal(bill.last.total, '39.99');
  });

  test('changing the amount keeps the 31st; changing the date starts again from there', async () => {
    const id = await saveBill('ben');
    await call('ben', 'public.skip_recurring_bill($1, $2)', [id, '2026-01-31']);
    await saveBill('ben', { amount: '42.50', next_due: '2026-02-28' }, id);
    await call('ben', 'public.skip_recurring_bill($1, $2)', [id, '2026-02-28']);
    assert.equal(await due(), '2026-03-31');
    await saveBill('ben', { next_due: '2026-04-05' }, id);
    await call('ben', 'public.skip_recurring_bill($1, $2)', [id, '2026-04-05']);
    assert.equal(await due(), '2026-05-05');
  });

  test('only whoever added it, or an admin, can change it', async () => {
    const id = await saveBill('ben');
    await assert.rejects(saveBill('cara', {}, id), /not_your_bill/);
    await assert.rejects(call('cara', 'public.skip_recurring_bill($1, $2)', [id, '2026-01-31']), /not_your_bill/);
    await assert.rejects(call('cara', 'public.delete_recurring_bill($1)', [id]), /not_your_bill/);
    const expense = await saveExpense('cara', { recurring: id, due: '2026-01-31' });
    await call('asha', 'public.delete_recurring_bill($1)', [id]);
    assert.equal((await call('cara', 'public.expense_detail($1)', [expense])).total, '39.99');
  });

  test('refuses amounts and schedules that make no sense', async () => {
    await assert.rejects(saveBill('ben', { amount: '0' }), /amount_check/);
    await assert.rejects(saveBill('ben', { every: 0 }), /every_check/);
    await assert.rejects(saveBill('ben', { unit: 'day' }), /unit_check/);
    await assert.rejects(saveBill('ben', { people: [randomUUID()] }), /unknown_person/);
  });

  test('a private account stays with the bill when an admin edits it', async () => {
    const card = (await t.as(users.ben, `insert into public.payment_accounts (name, shared) values ('Visa', false) returning id`)).rows[0].id;
    await assert.rejects(saveBill('asha', { payer: people.ben, account: card }), /wrong_account/);
    const id = await saveBill('ben', { payer: people.ben, account: card });
    await saveBill('asha', { payer: people.ben, account: card, amount: '41' }, id);
    assert.equal((await bills())[0].account, card);
  });

  test('a set amount locks the currency; a varying one does not', async () => {
    const change = () => t.as(users.asha, `update public.households set currency = 'INR' where id = $1`, [home]);
    const locked = async () => (await call('asha', 'public.household_money($1)', [home])).currencyLocked;
    await saveBill('ben', { amount: null });
    assert.equal(await locked(), false);
    await saveBill('ben');
    assert.equal(await locked(), true);
    await assert.rejects(change(), /currency_locked/);
  });
});

test('people keep their place in the household when others join or leave', async () => {
  const seats = async () => (await call('asha', 'public.household_money($1)', [home])).seats;
  const before = [people.asha, people.ben, people.cara];
  assert.deepEqual(await seats(), before);
  await call('ben', 'public.leave_household($1)', [home]);
  await call('dan', 'public.join_household($1)', [await call('asha', 'public.create_invite($1)', [home])]);
  assert.deepEqual((await seats()).slice(0, 3), before);
  assert.equal((await seats()).length, 4);
});

describe('who can see and use them', () => {
  test('outsiders get nothing', async () => {
    const id = await saveBill('ben');
    assert.deepEqual(await bills('dan'), []);
    assert.deepEqual(await categories('dan'), []);
    await assert.rejects(saveBill('dan'), /not_allowed/);
    await assert.rejects(call('dan', 'public.add_category($1, $2)', [home, 'Mine']), /not_allowed/);
    await assert.rejects(call('dan', 'public.delete_recurring_bill($1)', [id]), /not_your_bill/);
  });

  test('nobody can go round the checks', async () => {
    await assert.rejects(t.asAnon('select * from public.recurring_bills'), /permission denied/);
    await assert.rejects(t.asAnon('select public.household_bills($1)', [home]), /permission denied/);
    await assert.rejects(t.as(users.ben, 'delete from public.categories'), /permission denied/);
    await assert.rejects(t.as(users.ben, 'update public.recurring_bills set done = 5'), /permission denied/);
    await assert.rejects(call('ben', `private.save_expense($1, $2, '{}'::jsonb, null)`, [home, randomUUID()]), /permission denied/);
  });

  test('deleting a household takes its bills and categories with it', async () => {
    const id = await saveBill('ben', { category: await category('Wi-Fi') });
    await saveExpense('ben', { recurring: id, due: '2026-01-31', category: await category('Wi-Fi') });
    await t.as(users.asha, 'delete from public.households where id = $1', [home]);
    const left = await t.db.query<Row>('select (select count(*) from public.categories where household_id = $1) + (select count(*) from public.recurring_bills where household_id = $1) as n', [home]);
    assert.equal(Number(left.rows[0].n), 0);
  });
});
