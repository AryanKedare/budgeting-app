import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';

import { flowOf, type Month, type Part } from '../../src/lib/report.ts';
import { createTestDb, type TestDb } from './harness.ts';

let t: TestDb;
const users: Record<string, string> = {}; // name -> user id
let today: string;

const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await t.as(users[user], `select ${sql} as v`, params)).rows[0].v;
const month = (user: string, day = '2026-01-15') => call(user, 'public.my_month($1)', [day]) as Promise<Month>;
const partOf = async (user: string, name: string) => (await month(user)).parts!.find((p: Part) => p.name === name)!.id;
const recurring = (user: string) => call(user, 'public.my_recurring()');
const addAccount = async (user: string, name: string) =>
  (await t.as(users[user], `insert into public.payment_accounts (name) values ($1) returning id`, [name])).rows[0].id as string;
const day = async (sql: string) => (await t.db.query<any>(`select (${sql})::date::text as v`)).rows[0].v as string;

/** Far enough ahead that saving adds nothing by itself. */
const item = (changes: Record<string, unknown> = {}) => ({
  kind: 'expense', title: 'Mobile bill', category: null, part: null, amount: '20.00', currency: 'EUR', account: null,
  every: 1, unit: 'month', next_due: '2100-01-31', timezone: 'UTC', ...changes,
});
async function repeat(user: string, changes: Record<string, unknown> = {}, id: string = randomUUID()) {
  await call(user, 'public.save_personal_recurring($1, $2::jsonb)', [id, JSON.stringify(item(changes))]);
  return id;
}
async function move(user: string, changes: Record<string, unknown> = {}, id: string = randomUUID(), isNew = true) {
  const body = { part: null, title: 'Salary', amount: '3000.00', currency: 'EUR', moved_on: '2026-01-10', note: '', account: null, account_name: null, ...changes };
  await call(user, 'public.save_personal_move($1, $2::jsonb, $3)', [id, JSON.stringify(body), isNew]);
  return id;
}
const run = (moment: string) => t.db.query('select private.add_due_money($1)', [moment]);
const expenses = async (user: string) =>
  (await t.db.query<any>(`select spent_on::text as day, amount::text, title from public.personal_expenses where owner_id = $1 order by spent_on`, [users[user]])).rows;
const days = async (user: string) => (await expenses(user)).map((e) => e.day);
const plan = (user: string, at: string, parts: [string | null, string | null][], currency = 'EUR') =>
  call(user, 'public.save_plan($1, $2, $3::jsonb)', [at, currency, JSON.stringify(parts.map(([part, amount]) => ({ part, amount })))]);

before(async () => {
  t = await createTestDb();
  today = await day(`now() at time zone 'UTC'`);
});
beforeEach(async () => {
  for (const name of ['asha', 'ben']) users[name] = await t.addUser(name);
});

describe('payments that add themselves', () => {
  test('are added on their date, once, and counted from the first one', async () => {
    await repeat('ben');
    await run('2100-01-30T23:59:00Z');
    assert.deepEqual(await days('ben'), []);
    await run('2100-01-31T00:00:00Z');
    await run('2100-01-31T00:15:00Z');
    assert.deepEqual(await expenses('ben'), [{ day: '2100-01-31', amount: '20.00', title: 'Mobile bill' }]);
    await run('2100-03-31T12:00:00Z');
    assert.deepEqual(await days('ben'), ['2100-01-31', '2100-02-28', '2100-03-31']);
    assert.equal((await recurring('ben'))[0].next_due, '2100-04-30');
  });

  test('follow the day where their owner is', async () => {
    await repeat('ben', { timezone: 'Asia/Kolkata' });
    await repeat('asha', { timezone: 'America/New_York' });
    await run('2100-01-30T18:30:00Z'); // midnight in India
    assert.deepEqual([await days('ben'), await days('asha')], [['2100-01-31'], []]);
    await run('2100-01-31T05:00:00Z');
    assert.deepEqual(await days('asha'), ['2100-01-31']);
    await assert.rejects(repeat('ben', { timezone: 'Nowhere' }), /invalid_timezone/);
  });

  test('are added straight away when they are already due, up to a year back', async () => {
    const start = await day(`now() at time zone 'UTC' - interval '14 days'`);
    const id = await repeat('ben', { unit: 'week', next_due: start });
    assert.deepEqual(await days('ben'), [start, await day(`date '${start}' + 7`), today]);
    await repeat('ben', { unit: 'week', next_due: start }, id);
    assert.equal((await days('ben')).length, 3); // no copies when saved again
    await assert.rejects(repeat('ben', { next_due: await day(`now() at time zone 'UTC' - interval '3 years'`) }), /starts_too_early/);
  });

  test('stay deleted when their entry is deleted', async () => {
    await repeat('ben');
    await run('2100-01-31T00:00:00Z');
    await call('ben', `public.delete_personal_expense((select id from public.personal_expenses))`);
    await run('2100-02-01T00:00:00Z');
    assert.deepEqual(await days('ben'), []);
  });

  test('can change without rewriting what was added, or moving their day', async () => {
    const id = await repeat('ben');
    await run('2100-02-28T00:00:00Z');
    await repeat('ben', { amount: '25.555', next_due: '2100-03-31' }, id);
    await run('2100-04-30T00:00:00Z');
    assert.deepEqual((await expenses('ben')).map((e) => [e.day, e.amount]), [
      ['2100-01-31', '20.00'], ['2100-02-28', '20.00'], ['2100-03-31', '25.555'], ['2100-04-30', '25.555'],
    ]);
    await call('ben', 'public.delete_personal_recurring($1)', [id]);
    await run('2101-01-01T00:00:00Z');
    assert.equal((await days('ben')).length, 4);
  });

  test('become income or go to a part, with the account they use', async () => {
    const savings = await partOf('ben', 'Savings');
    const bank = await addAccount('ben', 'Bank');
    await repeat('ben', { kind: 'income', title: 'Salary', amount: '3000.00', account: bank });
    await repeat('ben', { kind: 'part', title: 'Savings', part: savings, amount: '500.10' });
    await repeat('ben', { account: bank });
    await run('2100-01-31T00:00:00Z');
    const january = await month('ben', '2100-01-01');
    assert.deepEqual(
      january.moves!.map((m) => [m.title, m.part, m.amount, m.account_name, m.automatic]).sort(),
      [['Salary', null, '3000.00', 'Bank', true], ['Savings', savings, '500.10', null, true]],
    );
    assert.deepEqual(january.automatic, january.entries.map((e) => e.id));
    assert.equal(january.entries[0].account_name, 'Bank');
    const flow = flowOf(january, 'EUR');
    assert.deepEqual([flow.received, flow.spent, flow.aside, flow.left], ['3000.00', '20.00', '500.10', '2479.90']);
  });

  test('one that is broken off by a removed part does not stop the others', async () => {
    await repeat('ben', { kind: 'part', title: 'Savings', part: await partOf('ben', 'Savings') });
    await repeat('ben');
    await call('ben', 'public.remove_part($1)', [await partOf('ben', 'Savings')]);
    await run('2100-01-31T00:00:00Z');
    assert.deepEqual([(await days('ben')).length, (await month('ben', '2100-01-01')).moves!.length], [1, 0]);
  });
});

describe('income and parts', () => {
  test('are kept exactly, and are not spending', async () => {
    await move('ben', { amount: '3000.005' });
    await move('ben', { part: await partOf('ben', 'Mortgage'), title: 'Mortgage', amount: '900.10' });
    await move('ben', { title: 'February', moved_on: '2026-02-01' });
    const january = await month('ben');
    assert.equal(january.entries.length, 0);
    const flow = flowOf(january, 'EUR');
    assert.deepEqual([flow.received, flow.aside, flow.left], ['3000.005', '900.10', '2099.905']);
  });

  test('a retried save makes no copy, and a deleted one cannot be edited', async () => {
    const id = await move('ben');
    await move('ben', {}, id);
    await move('ben', { amount: '3100' }, id, false);
    assert.deepEqual((await month('ben')).moves!.map((m) => m.amount), ['3100']);
    await call('ben', 'public.delete_personal_move($1)', [id]);
    await assert.rejects(move('ben', {}, id, false), /entry_gone/);
  });

  test('everybody starts with three parts and can add their own', async () => {
    const names = async (user: string) => (await month(user)).parts!.filter((p) => !p.removed).map((p) => p.name);
    assert.deepEqual(await names('ben'), ['Savings', 'Mortgage', 'Investments']);
    const pension = await call('ben', 'public.add_part($1)', [' Pension ']);
    assert.deepEqual(await names('ben'), ['Savings', 'Mortgage', 'Investments', 'Pension']);
    await assert.rejects(call('ben', 'public.add_part($1)', ['pension']), /part_exists/);
    await t.as(users.ben, `update public.personal_parts set name = 'Old age' where id = $1`, [pension]);
    assert.deepEqual(await names('asha'), ['Savings', 'Mortgage', 'Investments']);
  });

  test('a removed part stays in the months it was used in, and can come back', async () => {
    const savings = await partOf('ben', 'Savings');
    await move('ben', { part: savings, title: 'Savings', amount: '100' });
    await plan('ben', '2026-01-01', [[savings, '100']]);
    await call('ben', 'public.remove_part($1)', [savings]);
    const january = await month('ben');
    assert.deepEqual([january.moves!.length, january.plan], [1, []]);
    assert.equal(january.parts!.find((p) => p.id === savings)!.removed, true);
    assert.equal(await call('ben', 'public.add_part($1)', ['savings']), savings);
  });
});

describe('the plan', () => {
  const amounts = async (at: string) => (await month('ben', at)).plan!.map((p) => [p.part, p.amount]);

  test('holds from its month on, without rewriting earlier months', async () => {
    const savings = await partOf('ben', 'Savings');
    await plan('ben', '2026-01-20', [[null, '3000'], [savings, '500.50']]);
    await plan('ben', '2026-03-01', [[savings, null], [null, '3200']]);
    await plan('ben', '2026-03-02', [[null, '3300']]);
    assert.deepEqual(await amounts('2025-12-31'), []);
    assert.deepEqual((await amounts('2026-02-10')).sort(), [[savings, '500.50'], [null, '3000']].sort());
    assert.deepEqual(await amounts('2026-03-10'), [[null, '3300']]);
  });
});

describe('nobody else', () => {
  test('can read, change or use any of it', async () => {
    const savings = await partOf('ben', 'Savings');
    const salary = await move('ben');
    const phone = await repeat('ben');
    await plan('ben', '2026-01-01', [[null, '3000']]);
    for (const table of ['personal_moves', 'personal_recurring', 'personal_plan', 'personal_parts']) {
      const seen = await t.as(users.asha, `select 1 from public.${table} where owner_id = $1`, [users.ben]);
      assert.equal(seen.rows.length, 0, table);
      await assert.rejects(t.asAnon(`select 1 from public.${table}`), /permission denied/, table);
      await assert.rejects(t.as(users.ben, `delete from public.${table}`), /permission denied/, table);
    }
    assert.equal(await call('asha', 'public.personal_move($1)', [salary]), null);
    await assert.rejects(move('asha', {}, salary, false), /entry_gone/);
    await assert.rejects(move('asha', {}, salary), /entry_gone/);
    await assert.rejects(repeat('asha', {}, phone), /entry_gone/);
    await assert.rejects(move('asha', { part: savings }), /unknown_part/);
    await assert.rejects(repeat('asha', { kind: 'part', part: savings }), /unknown_part/);
    await assert.rejects(plan('asha', '2026-01-01', [[savings, '1']]), /unknown_part/);
    await assert.rejects(move('asha', { account: await addAccount('ben', 'Bank') }), /wrong_account/);
    await call('asha', 'public.delete_personal_move($1)', [salary]);
    await call('asha', 'public.delete_personal_recurring($1)', [phone]);
    await call('asha', 'public.remove_part($1)', [savings]);
    assert.equal((await t.as(users.asha, `update public.personal_parts set name = 'X' where id = $1`, [savings])).affected, 0);
    const own = await month('ben');
    assert.deepEqual([own.moves!.length, own.plan!.length, own.parts![0].removed, (await recurring('ben')).length], [1, 1, false, 1]);
    for (const f of [`my_recurring()`, `my_month('2026-01-01')`, `add_part('x')`]) {
      await assert.rejects(t.asAnon(`select public.${f}`), /permission denied/, f);
    }
    await assert.rejects(t.as(users.ben, `select private.add_due_money()`), /permission denied/);
    await assert.rejects(t.as(users.ben, `select private.check_own(null, null, null)`), /permission denied/);
  });

  test('keeps any of it when the account is deleted', async () => {
    await move('ben', { part: await partOf('ben', 'Savings') });
    await repeat('ben');
    await run('2100-01-31T00:00:00Z');
    await plan('ben', '2026-01-01', [[null, '3000']]);
    await call('ben', 'public.delete_account()');
    for (const table of ['personal_moves', 'personal_recurring', 'personal_plan', 'personal_parts', 'personal_expenses']) {
      assert.equal((await t.db.query(`select 1 from public.${table} where owner_id = $1`, [users.ben])).rows.length, 0, table);
    }
  });
});

test('impossible amounts and mixed-up kinds are refused', async () => {
  for (const amount of ['0', '-1', 'NaN']) {
    await assert.rejects(move('ben', { amount }), /violates check constraint/, amount);
    await assert.rejects(repeat('ben', { amount }), /violates check constraint/, amount);
  }
  await assert.rejects(repeat('ben', { kind: 'part' }), /violates check constraint/);
  await assert.rejects(repeat('ben', { kind: 'income', part: await partOf('ben', 'Savings') }), /violates check constraint/);
  await assert.rejects(repeat('ben', { every: 0 }), /violates check constraint/);
});
