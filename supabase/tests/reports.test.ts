import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';

import { createTestDb, type TestDb } from './harness.ts';

let t: TestDb;
let home: string;
let users: Record<string, string>;
let people: Record<string, string>;

const call = async (user: string, sql: string, params: unknown[] = []) => (await t.as(users[user], `select public.${sql} as v`, params)).rows[0].v;
const own = (user: string, amount: string, changes: Record<string, unknown> = {}) =>
  call(user, 'save_personal_expense($1, $2::jsonb, true)', [
    randomUUID(),
    JSON.stringify({ title: 'Secret lunch', category: null, amount, currency: 'EUR', spent_on: '2026-12-10', note: '', account: null, account_name: null, ...changes }),
  ]);
const share = (payer: string, shares: Record<string, string>, total: string, changes: Record<string, unknown> = {}) =>
  call(payer, 'save_expense($1, $2, $3::jsonb, null)', [
    home,
    randomUUID(),
    JSON.stringify({
      title: 'Shop', spent_on: '2026-12-11', bill_discount: '0', tax: '0', tip: '0',
      items: [{ name: 'Shop', price: total, discount: '0', people: Object.keys(shares).map((n) => people[n]) }],
      payers: [{ person: people[payer], amount: total }],
      shares: Object.entries(shares).map(([n, amount]) => ({ person: people[n], amount })),
      ...changes,
    }),
  ]);

before(async () => {
  t = await createTestDb();
});

beforeEach(async () => {
  users = { asha: await t.addUser('Asha'), ben: await t.addUser('Ben'), dan: await t.addUser('Dan') };
  home = await call('asha', `create_household('Home', 'EUR', 'UTC')`);
  await call('ben', 'join_household($1)', [await call('asha', 'create_invite($1)', [home])]);
  people = Object.fromEntries((await call('asha', 'household_money($1)', [home])).people.map((p: any) => [p.name.toLowerCase(), p.id]));
});

describe('asking for a report', () => {
  test('sends it to the address of your own account', async () => {
    const { rows } = await t.db.query<{ email: string }>(`select email from auth.users where id = $1`, [users.asha]);
    assert.deepEqual(await call('asha', `start_report('own')`), { email: rows[0].email, name: 'Asha' });
  });

  test('is only for the people in the household, and the app admin', async () => {
    await call('ben', `start_report('household', $1)`, [home]);
    await assert.rejects(call('dan', `start_report('household', $1)`, [home]), /not_allowed/);
    await assert.rejects(call('ben', `start_report('household')`), /not_allowed/);
    await assert.rejects(call('ben', `start_report('app')`), /not_app_admin/);
    await assert.rejects(call('ben', `app_report('2026-12-01')`), /not_app_admin/);
    for (const other of [null, '', 'everything']) await assert.rejects(call('ben', 'start_report($1)', [other]), /not_allowed/);
    await assert.rejects(t.asAnon(`select public.start_report('own')`), /permission denied/);
  });

  test('works ten times a day', async () => {
    for (let i = 0; i < 10; i++) await call('asha', `start_report('own')`);
    await assert.rejects(call('asha', `start_report('own')`), /report_limit/);
    await call('ben', `start_report('own')`);
    await t.db.query(`update private.reports set asked_at = now() - interval '25 hours' where user_id = $1`, [users.asha]);
    await call('asha', `start_report('own')`);
  });
});

describe('your own month', () => {
  test('adds up what you spent alone and your part of shared bills, to the last digit', async () => {
    await own('asha', '10.10');
    await own('asha', '0.205');
    await share('ben', { asha: '5.00', ben: '5.00' }, '10.00');
    await own('asha', '7.00', { spent_on: '2026-11-30' });
    await own('asha', '99.00', { spent_on: '2027-01-01' });
    const { currencies } = await call('asha', `my_report('2026-12-24')`);
    assert.equal(currencies.length, 1);
    assert.equal(Number(currencies[0].total), 15.305);
    assert.equal(Number(currencies[0].before), 7);
    assert.equal(currencies[0].count, 3);
    assert.deepEqual(currencies[0].months.map((m: any) => [m.month, Number(m.amount)]), [['2026-11-01', 7], ['2026-12-01', 15.305]]);
    const sum = currencies[0].categories.reduce((n: number, c: any) => n + Number(c.amount), 0);
    assert.equal(Math.round(sum * 1000), 15305);
  });

  test('keeps currencies apart, yours first', async () => {
    await own('asha', '5', { currency: 'CHF' });
    await own('asha', '6');
    const { rows } = await t.db.query<{ currency: string }>(`select currency from public.profiles where id = $1`, [users.asha]);
    await t.db.query(`update public.profiles set currency = 'EUR' where id = $1`, [users.asha]);
    const { currencies } = await call('asha', `my_report('2026-12-01')`);
    assert.deepEqual(currencies.map((c: any) => [c.currency, Number(c.total)]), [['EUR', 6], ['CHF', 5]]);
    assert.ok(rows[0].currency);
  });

  test('has budgets, income and savings', async () => {
    await own('asha', '30');
    await call('asha', 'save_budgets($1, $2, $3::jsonb)', ['2026-12-01', 'EUR', JSON.stringify([{ category: null, amount: '100' }])]);
    const [{ id: part }] = (await call('asha', `my_month('2026-12-01')`)).parts;
    for (const [to, amount] of [[null, '2000'], [part, '250.50']]) {
      await call('asha', 'save_personal_move($1, $2::jsonb, true)', [
        randomUUID(),
        JSON.stringify({ part: to, title: 'Money', amount, currency: 'EUR', moved_on: '2026-12-02', note: '', account: null, account_name: null }),
      ]);
    }
    const [eur] = (await call('asha', `my_report('2026-12-01')`)).currencies;
    assert.deepEqual([Number(eur.received), Number(eur.aside)], [2000, 250.5]);
    assert.deepEqual(eur.budgets.map((b: any) => [b.name, Number(b.amount), Number(b.spent)]), [['All spending', 100, 30]]);
  });

  test('is empty without anything in it, and never somebody else’s', async () => {
    await own('ben', '55');
    assert.deepEqual(await call('asha', `my_report('2026-12-01')`), { currencies: [] });
  });
});

describe('a household’s month', () => {
  test('has the totals, and who paid what', async () => {
    await share('asha', { asha: '10.05', ben: '10.05' }, '20.10');
    await share('ben', { asha: '2.00', ben: '2.00' }, '4.00', { spent_on: '2026-11-02' });
    await own('asha', '500');
    const { name, currencies: [eur] } = await call('ben', `household_report($1, '2026-12-24')`, [home]);
    assert.deepEqual([name, eur.currency, Number(eur.total), Number(eur.before), eur.count], ['Home', 'EUR', 20.1, 4, 1]);
    assert.deepEqual(eur.people.map((p: any) => [p.name, Number(p.paid), Number(p.share)]), [['Asha', 20.1, 10.05], ['Ben', 0, 10.05]]);
    assert.deepEqual(eur.months.map((m: any) => Number(m.amount)), [4, 20.1]);
  });

  test('says nothing to somebody outside it', async () => {
    await share('asha', { asha: '5' }, '5');
    const { rows } = await t.as(users.dan, `select public.household_report($1, '2026-12-01') as v`, [home]);
    assert.ok(rows.length === 0 || rows[0].v === null);
  });
});

test('the app’s month counts use, not money', async () => {
  await t.db.query(`update auth.users set raw_app_meta_data = '{"app_admin": true}' where id = $1`, [users.dan]);
  await own('asha', '777.77');
  await share('asha', { asha: '888.88' }, '888.88');
  const report = await call('dan', `app_report(current_date)`);
  assert.equal(report.months.length, 6);
  const now = report.months.at(-1);
  assert.ok(now.joined >= 3 && now.groups >= 1 && now.shared >= 1 && now.own >= 1);
  assert.doesNotMatch(JSON.stringify(report), /777|888|Secret/);
});
