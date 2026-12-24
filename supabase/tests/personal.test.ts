import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';

import { reportFor, type Month } from '../../src/lib/report.ts';
import { createTestDb, type TestDb } from './harness.ts';

let t: TestDb;
let home: string;
const users: Record<string, string> = {}; // name -> user id
const people: Record<string, string> = {}; // name -> person in Home's books

const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await t.as(users[user], `select ${sql} as v`, params)).rows[0].v;
const month = (user: string, day = '2026-12-24') => call(user, 'public.my_month($1)', [day]) as Promise<Month>;
const spent = async (user: string, day?: string, currency = 'EUR') => reportFor(await month(user, day), currency).total;
const categoryOf = async (user: string, name: string) =>
  (await call(user, 'public.my_categories()')).find((c: any) => c.name === name)?.id as string;
const addAccount = async (user: string, name: string) =>
  (await t.as(users[user], `insert into public.payment_accounts (name) values ($1) returning id`, [name])).rows[0].id as string;

async function save(user: string, amount: string, changes: Record<string, unknown> = {}, id: string = randomUUID(), isNew = true) {
  const body = { title: 'Lunch', category: null, amount, currency: 'EUR', spent_on: '2026-12-10', note: '', account: null, account_name: null, ...changes };
  await call(user, 'public.save_personal_expense($1, $2::jsonb, $3)', [id, JSON.stringify(body), isNew]);
  return id;
}
const get = (user: string, id: string) => call(user, 'public.personal_expense($1)', [id]);

/** A household bill for one thing, with the split written out. */
async function shareBill(user: string, payer: string, shares: Record<string, string>, total: string, changes: Record<string, unknown> = {}) {
  const id = randomUUID();
  const body = {
    title: 'Shop', spent_on: '2026-12-11', bill_discount: '0', tax: '0', tip: '0',
    items: [{ name: 'Shop', price: total, discount: '0', people: Object.keys(shares).map((n) => people[n]) }],
    payers: [{ person: people[payer], amount: total }],
    shares: Object.entries(shares).map(([n, amount]) => ({ person: people[n], amount })),
    ...changes,
  };
  await call(user, 'public.save_expense($1, $2, $3::jsonb, null)', [home, id, JSON.stringify(body)]);
  return id;
}
const budget = (user: string, day: string, budgets: [string | null, string | null][], currency = 'EUR') =>
  call(user, 'public.save_budgets($1, $2, $3::jsonb)', [
    day, currency, JSON.stringify(budgets.map(([category, amount]) => ({ category, amount }))),
  ]);

before(async () => {
  t = await createTestDb();
});

// Asha is admin of Home; Ben is a member; Dan is an outsider.
beforeEach(async () => {
  for (const name of ['asha', 'ben', 'dan']) users[name] = await t.addUser(name);
  home = (await t.as(users.asha, `select public.create_household('Home', 'EUR', 'UTC') as id`)).rows[0].id;
  const code = (await t.as(users.asha, `select public.create_invite($1) as code`, [home])).rows[0].code;
  await t.as(users.ben, `select public.join_household($1)`, [code]);
  for (const p of (await call('asha', 'public.household_money($1)', [home])).people) people[p.name] = p.id;
});

describe('private expenses', () => {
  test('keep the amount exactly as typed, with the account it came from', async () => {
    const account = await addAccount('ben', 'Cash');
    const id = await save('ben', '12.340', { account, title: ' Book ', category: await categoryOf('ben', 'Shopping') });
    const saved = await get('ben', id);
    assert.deepEqual([saved.title, saved.amount, saved.currency, saved.account_name], ['Book', '12.340', 'EUR', 'Cash']);
  });

  test('are invisible to everybody else, admins included', async () => {
    const id = await save('ben', '5.00');
    for (const user of ['asha', 'dan']) {
      assert.equal(await get(user, id), null);
      assert.equal((await month(user)).entries.length, 0);
      for (const table of ['personal_expenses', 'personal_budgets', 'personal_attachments']) {
        assert.equal((await t.as(users[user], `select 1 from public.${table}`)).rows.length, 0, table);
      }
      await assert.rejects(save(user, '1.00', {}, id), /expense_gone/);
      await assert.rejects(save(user, '1.00', {}, id, false), /expense_gone/);
      await call(user, 'public.delete_personal_expense($1)', [id]);
    }
    assert.equal((await get('ben', id)).amount, '5.00');
    await assert.rejects(t.asAnon(`select public.my_month('2026-12-01')`), /permission denied/);
    await assert.rejects(t.asAnon(`select 1 from public.personal_expenses`), /permission denied/);
  });

  test('cannot be written to directly', async () => {
    const id = await save('ben', '5.00');
    await assert.rejects(t.as(users.ben, `update public.personal_expenses set amount = 1 where id = $1`, [id]), /permission denied/);
    await assert.rejects(t.as(users.ben, `insert into public.personal_budgets (owner_id, currency, starts) values ($1, 'EUR', '2026-12-01')`, [users.ben]), /permission denied/);
  });

  test('retrying a save does not make a second one, and editing a deleted one is refused', async () => {
    const id = await save('ben', '5.00');
    await save('ben', '5.00', {}, id);
    await save('ben', '6.00', {}, id, false);
    assert.equal(await spent('ben'), '6.00');
    await call('ben', 'public.delete_personal_expense($1)', [id]);
    await assert.rejects(save('ben', '7.00', {}, id, false), /expense_gone/);
    assert.equal(await spent('ben'), '0');
  });

  test('refuse other people\'s accounts and categories, and impossible amounts', async () => {
    await assert.rejects(save('ben', '1.00', { account: await addAccount('asha', 'Asha card') }), /wrong_account/);
    await assert.rejects(save('ben', '1.00', { category: await categoryOf('asha', 'Fun') }), /unknown_category/);
    for (const amount of ['0', '-1', 'NaN']) await assert.rejects(save('ben', amount), /violates check constraint/, amount);
  });

  test('keep the name of an account that has been removed, even after an edit', async () => {
    const id = await save('ben', '5.00', { account: await addAccount('ben', 'Old card') });
    await t.as(users.ben, `delete from public.payment_accounts where name = 'Old card' and owner_id = $1`, [users.ben]);
    await save('ben', '5.50', { account_name: 'Old card' }, id, false);
    assert.equal((await get('ben', id)).account_name, 'Old card');
    await save('ben', '5.50', { account_name: 'Made up' }, id, false);
    assert.equal((await get('ben', id)).account_name, null);
  });

  test('keep their own currency when yours changes', async () => {
    await save('ben', '5.00');
    await t.as(users.ben, `update public.profiles set currency = 'INR' where id = $1`, [users.ben]);
    const now = await month('ben');
    assert.equal(now.currency, 'INR');
    assert.equal(reportFor(now, 'EUR').total, '5.00');
    assert.equal(reportFor(now, 'INR').total, '0');
  });
});

describe('private categories', () => {
  test('everybody starts with the same ones and changes only their own', async () => {
    const before = await call('asha', 'public.my_categories()');
    assert.equal(before.length, 10);
    await t.as(users.ben, `insert into public.personal_categories (name) values ('Pets')`);
    await assert.rejects(t.as(users.ben, `insert into public.personal_categories (name) values (' pets')`), /personal_categories_name_idx/);
    const mine = await categoryOf('asha', 'Fun');
    assert.equal((await t.as(users.ben, `update public.personal_categories set name = 'X' where id = $1`, [mine])).affected, 0);
    assert.equal((await t.as(users.ben, `delete from public.personal_categories where id = $1`, [mine])).affected, 0);
    assert.deepEqual(await call('asha', 'public.my_categories()'), before);
  });

  test('removing one keeps its expenses', async () => {
    const fun = await categoryOf('ben', 'Fun');
    const id = await save('ben', '5.00', { category: fun });
    await budget('ben', '2026-12-01', [[fun, '50']]);
    await t.as(users.ben, `delete from public.personal_categories where id = $1`, [fun]);
    assert.equal((await get('ben', id)).category, null);
    assert.deepEqual((await month('ben')).budgets, []);
  });
});

describe('the monthly report', () => {
  test('counts your share of household bills, and shows what you paid apart', async () => {
    await save('ben', '10.10');
    await shareBill('asha', 'ben', { asha: '5.00', ben: '5.00' }, '10.00');
    await shareBill('asha', 'asha', { asha: '4.00' }, '4.00'); // nothing to do with Ben
    const report = reportFor(await month('ben'), 'EUR');
    assert.deepEqual([report.personal, report.household, report.total], ['10.10', '5.00', '15.10']);
    assert.equal(report.paid.total, '20.10');
    assert.equal(await spent('asha'), '9.00');
  });

  test('puts household categories with the same name together with your own', async () => {
    const all = await call('asha', 'public.household_categories($1)', [home]);
    const id = (name: string) => all.find((c: any) => c.name === name).id;
    await shareBill('asha', 'asha', { asha: '2.00', ben: '2.00' }, '4.00', { category: id('Coffee') });
    await save('ben', '4.00', { category: await categoryOf('ben', 'Eating out') });
    const { categories } = reportFor(await month('ben'), 'EUR');
    assert.deepEqual(categories.map((c) => [c.name, c.total]), [['Eating out', '6.00']]);
  });

  test('includes only its own month, and totals for the year before it', async () => {
    await save('ben', '1.00', { spent_on: '2026-12-01' });
    await save('ben', '2.00', { spent_on: '2026-12-31' });
    await save('ben', '4.00', { spent_on: '2026-11-30' });
    await save('ben', '8.00', { spent_on: '2026-01-01' });
    await save('ben', '16.00', { spent_on: '2025-12-31' });
    await save('ben', '32.00', { spent_on: '2027-01-01' });
    const december = await month('ben', '2026-12-31');
    assert.equal(reportFor(december, 'EUR').total, '3.00');
    assert.deepEqual(december.months.map((m) => [m.month, m.personal]), [
      ['2026-01-01', '8.00'], ['2026-11-01', '4.00'], ['2026-12-01', '3.00'],
    ]);
  });

  test('counts repayments as cash, never as spending', async () => {
    await shareBill('asha', 'asha', { asha: '5.00', ben: '5.00' }, '10.00');
    await call('ben', `public.save_settlement($1, $2, $3, $4, '5.00', '2026-12-20', $5)`, [
      home, randomUUID(), people.ben, people.asha, await addAccount('ben', 'Bank'),
    ]);
    const ben = reportFor(await month('ben'), 'EUR');
    assert.deepEqual([ben.total, ben.paid.total, ben.paid.received], ['5.00', '5.00', '0']);
    assert.deepEqual(ben.paid.accounts, [{ name: 'Bank', amount: '5.00' }]);
    const asha = await month('asha');
    assert.equal(reportFor(asha, 'EUR').paid.received, '5.00');
    assert.equal(asha.repayments[0].account_name, null); // which account Ben used is not in Asha's report
  });

  test('stays the same after somebody moves out', async () => {
    await shareBill('asha', 'asha', { asha: '5.00', ben: '5.00' }, '10.00');
    await call('ben', 'public.leave_household($1)', [home]);
    assert.equal(await spent('ben'), '5.00');
    await shareBill('asha', 'asha', { asha: '9.00' }, '9.00');
    assert.equal((await month('ben')).entries.length, 1);
  });
});

describe('budgets', () => {
  const amounts = async (user: string, day: string) => (await month(user, day)).budgets.map((b) => [b.name, b.amount]);

  test('hold from their month on, without rewriting earlier months', async () => {
    const food = await categoryOf('ben', 'Groceries');
    await budget('ben', '2026-10-15', [[null, '1000.50'], [food, '300']]);
    await budget('ben', '2026-12-24', [[food, '250'], [null, null]]);
    assert.deepEqual(await amounts('ben', '2026-09-30'), []);
    assert.deepEqual(await amounts('ben', '2026-11-05'), [[null, '1000.50'], ['Groceries', '300']]);
    assert.deepEqual(await amounts('ben', '2026-12-01'), [['Groceries', '250']]);
    assert.deepEqual(await amounts('ben', '2027-06-01'), [['Groceries', '250']]);
  });

  test('changing one twice in a month keeps the last', async () => {
    await budget('ben', '2026-12-01', [[null, '100']]);
    await budget('ben', '2026-12-20', [[null, '200']]);
    assert.deepEqual(await amounts('ben', '2026-12-24'), [[null, '200']]);
  });

  test('are kept per currency, and are nobody else\'s', async () => {
    await budget('ben', '2026-12-01', [[null, '100']]);
    await budget('ben', '2026-12-01', [[null, '9000']], 'INR');
    assert.deepEqual((await month('ben')).budgets.map((b) => [b.currency, b.amount]).sort(), [['EUR', '100'], ['INR', '9000']]);
    assert.deepEqual(await amounts('asha', '2026-12-24'), []);
    await assert.rejects(budget('asha', '2026-12-01', [[await categoryOf('ben', 'Fun'), '5']]), /unknown_category/);
    await assert.rejects(budget('ben', '2026-12-01', [[null, '0']]), /violates check constraint/);
  });
});

describe('private bill files', () => {
  const upload = (user: string, path: string, bucket = 'personal-bills') =>
    t.as(users[user], `insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3)`, [bucket, path, users[user]]);
  const canRead = async (user: string, path: string) =>
    (await t.as(users[user], `select 1 from storage.objects where name = $1`, [path])).rows.length === 1;

  test('only their owner can add, open or remove them', async () => {
    const id = await save('ben', '5.00');
    const path = `${users.ben}/${id}/${randomUUID()}.jpg`;
    await assert.rejects(upload('asha', path), /row-level security/);
    await assert.rejects(upload('ben', path, 'bills'), /row-level security/);
    await upload('ben', path);
    await assert.rejects(call('asha', 'public.add_personal_attachment($1, $2)', [id, path]), /expense_gone/);
    await call('ben', 'public.add_personal_attachment($1, $2)', [id, path]);
    assert.deepEqual((await get('ben', id)).files, [path]);
    assert.equal((await month('ben')).entries[0].files, 1);
    assert.equal(await canRead('ben', path), true);
    assert.equal(await canRead('asha', path), false);
    await call('asha', 'public.remove_personal_attachment($1)', [path]);
    assert.equal((await t.as(users.asha, `delete from storage.objects where name = $1`, [path])).affected, 0);
    assert.deepEqual(await call('ben', 'public.delete_personal_expense($1)', [id]), [path]);
    assert.equal((await t.as(users.ben, `delete from storage.objects where name = $1`, [path])).affected, 1);
  });

  test('cannot be filed under somebody else, another expense or an odd path', async () => {
    const id = await save('ben', '5.00');
    const other = await save('ben', '6.00');
    for (const path of [`${users.asha}/${id}/${randomUUID()}.jpg`, `${users.ben}/${randomUUID()}/${randomUUID()}.jpg`, `${users.ben}/${id}/evil.html`]) {
      await assert.rejects(upload('ben', path), /row-level security/, path);
    }
    await assert.rejects(call('ben', 'public.add_personal_attachment($1, $2)', [other, `${users.ben}/${id}/${randomUUID()}.jpg`]), /expense_gone/);
  });
});

test('deleting an account deletes everything private', async () => {
  await save('ben', '5.00');
  await budget('ben', '2026-12-01', [[null, '100']]);
  await t.db.query(`delete from auth.users where id = $1`, [users.ben]);
  for (const table of ['personal_expenses', 'personal_budgets', 'personal_categories']) {
    assert.equal((await t.db.query(`select 1 from public.${table} where owner_id = $1`, [users.ben])).rows.length, 0, table);
  }
});
