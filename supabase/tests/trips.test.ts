import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';

import { createTestDb, type TestDb } from './harness.ts';

let t: TestDb;
let trip: string;
const users: Record<string, string> = {}; // name -> user id
const people: Record<string, string> = {}; // name -> person in the trip's books

const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await t.as(users[user], `select ${sql} as v`, params)).rows[0].v;
/** Days from now, as the database sees it, in UTC. */
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const plan = (user: string, from: string, to: string, timezone = 'UTC') =>
  call(user, `public.create_trip('Lisbon', 'EUR', $1, $2, $3)`, [timezone, from, to]) as Promise<string>;
const endIt = () => t.db.query(`update public.households set starts_on = $1, ends_on = $2 where id = $3`, [day(-9), day(-2), trip]);
const invite = (user: string) => call(user, 'public.create_invite($1)', [trip]) as Promise<string>;
const join = (user: string, code: string) => call(user, 'public.join_household($1)', [code]);

async function spend(user: string, id: string = randomUUID(), version: number | null = null, title = 'Dinner') {
  const body = {
    title, spent_on: day(-3), bill_discount: '0', tax: '0', tip: '0',
    items: [{ name: 'Dinner', price: '30.00', discount: '0', people: [people.asha, people.ben] }],
    payers: [{ person: people.asha, amount: '30.00' }],
    shares: [{ person: people.asha, amount: '15.00' }, { person: people.ben, amount: '15.00' }],
  };
  await call(user, 'public.save_expense($1, $2, $3::jsonb, $4)', [trip, id, JSON.stringify(body), version]);
  return id;
}
const pay = (user: string) =>
  call(user, 'public.save_settlement($1, $2, $3, $4, $5, $6)', [trip, randomUUID(), people.ben, people.asha, '15.00', day(0)]);
const setDates = (user: string, from: string, to: string) =>
  t.as(users[user], `update public.households set starts_on = $1, ends_on = $2 where id = $3 returning id`, [from, to, trip]);

before(async () => {
  t = await createTestDb();
});

// Asha is admin of the trip; Ben is on it; Dan is not.
beforeEach(async () => {
  for (const name of ['asha', 'ben', 'dan']) users[name] = await t.addUser(name);
  trip = await plan('asha', day(-5), day(5));
  await join('ben', await invite('asha'));
  for (const p of (await call('asha', 'public.household_money($1)', [trip])).people) people[p.name] = p.id;
});

describe('planning a trip', () => {
  test('whoever plans it is its admin, and others join with a code', async () => {
    const { rows } = await t.as(users.ben, `select kind, currency, starts_on::text, ends_on::text from public.households`);
    assert.deepEqual(rows, [{ kind: 'trip', currency: 'EUR', starts_on: day(-5), ends_on: day(5) }]);
    const members = await t.as(users.ben, `select user_id, role from public.household_members order by role`);
    assert.deepEqual(members.rows, [{ user_id: users.asha, role: 'admin' }, { user_id: users.ben, role: 'member' }]);
    assert.equal((await t.as(users.dan, `select id from public.households`)).rows.length, 0);
  });

  test('it starts with categories for travelling, and a home keeps its own', async () => {
    const names = async (id: string) =>
      (await t.db.query<any>(`select name from public.categories where household_id = $1 and parent_id is null order by position`, [id])).rows.map((r) => r.name);
    assert.deepEqual(await names(trip), ['Travel', 'Stay', 'Eating out', 'Groceries', 'Transport', 'Fun', 'Shopping', 'Other']);
    const home = await call('asha', `public.create_household('Home', 'EUR', 'UTC')`);
    assert.equal((await names(home))[0], 'Home bills');
    const { rows } = await t.db.query<any>(`select kind, starts_on, ends_on from public.households where id = $1`, [home]);
    assert.deepEqual(rows, [{ kind: 'home', starts_on: null, ends_on: null }]);
  });

  test('it cannot end before it starts, or already be over', async () => {
    await assert.rejects(plan('asha', day(3), day(2)), /trip_dates/);
    await assert.rejects(plan('asha', day(-9), day(-2)), /trip_already_over/);
    await plan('asha', day(0), day(0));
    await assert.rejects(t.asAnon(`select public.create_trip('X', 'EUR', 'UTC', $1, $2)`, [day(0), day(1)]), /permission denied/);
  });

  test('only an admin moves its dates, and it always has both', async () => {
    assert.equal((await setDates('ben', day(-5), day(9))).rows.length, 0);
    assert.equal((await setDates('asha', day(-5), day(9))).rows.length, 1);
    await assert.rejects(t.as(users.asha, `update public.households set ends_on = null where id = $1`, [trip]), /trip_dates/);
    await assert.rejects(t.as(users.asha, `update public.households set kind = 'home' where id = $1`, [trip]), /permission denied/);
  });

  test('a home cannot be given an end', async () => {
    const home = await call('asha', `public.create_household('Home', 'EUR', 'UTC')`);
    await assert.rejects(t.as(users.asha, `update public.households set ends_on = $1 where id = $2`, [day(1), home]), /trip_dates/);
  });
});

describe('when it is over', () => {
  test('the last day still counts, in the time zone of the trip', async () => {
    const over = async (timezone: string, moment: string) => {
      await t.db.query(`update public.households set starts_on = '2026-07-01', ends_on = '2026-07-10', timezone = $1 where id = $2`, [timezone, trip]);
      return (await t.db.query<any>(`select private.is_over($1, $2) as v`, [trip, moment])).rows[0].v;
    };
    assert.equal(await over('UTC', '2026-07-10T23:59:00Z'), false);
    assert.equal(await over('UTC', '2026-07-11T00:00:00Z'), true);
    assert.equal(await over('Asia/Tokyo', '2026-07-10T14:59:00Z'), false);
    assert.equal(await over('Asia/Tokyo', '2026-07-10T15:00:00Z'), true);
    assert.equal(await over('America/New_York', '2026-07-11T03:59:00Z'), false);
  });

  test('expenses can be read but not added, changed or deleted, even by an admin', async () => {
    const id = await spend('asha');
    await endIt();
    await assert.rejects(spend('asha'), /trip_over/);
    await assert.rejects(spend('asha', id, 1, 'Lunch'), /trip_over/);
    await assert.rejects(call('asha', 'public.delete_expense($1)', [id]), /trip_over/);
    assert.equal((await call('ben', 'public.expense_detail($1)', [id])).title, 'Dinner');
  });

  test('everybody can still settle up', async () => {
    await spend('asha');
    await endIt();
    await pay('ben');
    const { people: after } = await call('ben', 'public.household_money($1)', [trip]);
    assert.deepEqual(after.map((p: any) => Number(p.balance)), [0, 0]);
    const { rows } = await t.as(users.ben, `select id from public.settlements`);
    await call('ben', 'public.delete_settlement($1)', [rows[0].id]);
  });

  test('the list, stores, items and categories are closed too', async () => {
    const item = randomUUID();
    await call('ben', `public.add_to_list($1, $2, 'Sunscreen')`, [trip, item]);
    const store = await call('ben', `public.add_store($1, 'Lidl')`, [trip]);
    const product = await call('ben', `public.add_product($1, 'Rice', 'kg')`, [trip]);
    await endIt();
    await assert.rejects(call('ben', `public.add_to_list($1, $2, 'Hats')`, [trip, randomUUID()]), /trip_over/);
    await assert.rejects(call('ben', 'public.set_got($1, true)', [item]), /trip_over/);
    await assert.rejects(call('asha', `public.rename_store($1, 'Aldi')`, [store]), /trip_over/);
    await assert.rejects(call('asha', `public.set_stock($1, '3')`, [product]), /trip_over/);
    await assert.rejects(call('ben', `public.add_category($1, 'Boats')`, [trip]), /trip_over/);
  });

  test('nobody new can join, not even with a code from before', async () => {
    const code = await invite('asha');
    await endIt();
    await assert.rejects(join('dan', code), /invalid_invite/);
    await assert.rejects(invite('asha'), /trip_over/);
  });

  test('moving the last day opens it again', async () => {
    await endIt();
    await setDates('asha', day(-9), day(0));
    await spend('ben');
  });

  test('a home is never over', async () => {
    const home = await call('asha', `public.create_household('Home', 'EUR', 'UTC')`);
    assert.equal((await t.db.query<any>(`select private.is_over($1, '2999-01-01') as v`, [home])).rows[0].v, false);
  });

  test('what was added to the list just before is not announced any more', async () => {
    await t.db.query(`insert into private.push_devices (token, user_id) values ($1, $2)`, [`ExponentPushToken[${randomUUID()}]`, users.asha]);
    await call('ben', `public.add_to_list($1, $2, 'Sunscreen')`, [trip, randomUUID()]);
    await endIt();
    await t.db.query(`delete from net.sent`);
    await t.db.query(`select private.send_alerts(now() + interval '10 minutes')`);
    assert.equal((await t.db.query(`select 1 from net.sent`)).rows.length, 0);
  });

  test('old list items are still cleared out, together with those of other households', async () => {
    const item = randomUUID();
    await call('ben', `public.add_to_list($1, $2, 'Sunscreen')`, [trip, item]);
    await call('ben', 'public.set_got($1, true)', [item]);
    await endIt();
    await t.db.query(`select private.send_alerts(now() + interval '31 days')`);
    assert.equal((await t.db.query(`select 1 from public.list_items where id = $1`, [item])).rows.length, 0);
  });
});

describe('afterwards', () => {
  test('a trip that is over can be deleted, with everything in it', async () => {
    const id = await spend('asha');
    await call('ben', `public.add_store($1, 'Lidl')`, [trip]);
    await endIt();
    assert.equal((await t.as(users.ben, `delete from public.households where id = $1 returning id`, [trip])).rows.length, 0);
    assert.equal((await t.as(users.asha, `delete from public.households where id = $1 returning id`, [trip])).rows.length, 1);
    assert.equal((await t.db.query(`select 1 from public.expenses where id = $1`, [id])).rows.length, 0);
  });

  test('somebody on it can delete their account, and the books stay', async () => {
    const id = await spend('asha');
    await endIt();
    await t.db.query(`delete from auth.users where id = $1`, [users.asha]);
    const { rows } = await t.db.query<any>(`select created_by, total::text from public.expenses where id = $1`, [id]);
    assert.deepEqual(rows, [{ created_by: null, total: '30.00' }]);
  });

  test('shared account names are visible while it lasts, and to people you still live with', async () => {
    await t.as(users.asha, `insert into public.payment_accounts (name) values ('Travel card')`);
    const seen = async () => (await t.as(users.ben, `select name from public.payment_accounts`)).rows.map((r) => r.name);
    assert.deepEqual(await seen(), ['Travel card']);
    await endIt();
    assert.deepEqual(await seen(), []);
    assert.equal((await t.as(users.asha, `select name from public.payment_accounts`)).rows.length, 1);
    const home = await call('asha', `public.create_household('Home', 'EUR', 'UTC')`);
    await join('ben', await call('asha', 'public.create_invite($1)', [home]));
    assert.deepEqual(await seen(), ['Travel card']);
  });

  test('your part of it counts in your monthly report', async () => {
    await spend('asha');
    await endIt();
    const { entries } = await call('ben', 'public.my_month($1)', [day(-3)]);
    assert.deepEqual(entries.map((e: any) => [e.household_name, e.share]), [['Lisbon', '15.00']]);
  });
});
