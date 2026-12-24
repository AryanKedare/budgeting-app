import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';

import { createTestDb, type Row, type TestDb } from './harness.ts';

let t: TestDb;
let home: string;
let seen = 0; // the last web request already looked at
const users: Record<string, string> = {}; // name -> user id
const people: Record<string, string> = {}; // name -> person in Home's books
const phone = (name: string) => `ExponentPushToken[${name}]`;

const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await t.as(users[user], `select ${sql} as v`, params)).rows[0].v;
const list = (user = 'asha'): Promise<Row> => call(user, 'public.household_list($1)', [home]);
const names = async () => (await list()).open.map((i: Row) => i.name);
const sql = async (text: string, params: unknown[] = []) => (await t.db.query<Row>(text, params)).rows;

/** Adds something at a chosen moment. */
async function add(user: string, name: string, at = '2026-06-10T20:00:00Z', amount = '', id: string = randomUUID()) {
  await call(user, 'public.add_to_list($1, $2, $3, $4)', [home, id, name, amount]);
  await sql('update public.list_items set added_at = $2 where id = $1', [id, at]);
  return id;
}
/** Web requests since the last look. */
async function requests() {
  const rows = await sql('select * from net.sent where id > $1 order by id', [seen]);
  seen = rows.at(-1)?.id ?? seen;
  return rows;
}
/** Runs the job as if it were `at`, and returns what it sent, as "ben: message". Expo leaves it unanswered. */
async function run(at: string): Promise<string[]> {
  await sql('select private.send_alerts($1)', [at]);
  return (await requests())
    .flatMap((r) => (r.url.endsWith('/send') ? r.body : []))
    .map((m: Row) => `${m.to.slice(18, -1)}: ${m.body}`)
    .sort();
}
/** The same, with Expo accepting everything. */
async function tick(at: string): Promise<string[]> {
  const sent = await run(at);
  if (sent.length > 0) await reply(seen, 200, { data: sent.map(() => ({ status: 'ok' })) });
  return sent;
}
const reply = (id: number, status: number | null, body: unknown = null) =>
  sql('insert into net._http_response (id, status_code, content) values ($1, $2, $3)', [
    id, status, typeof body === 'string' ? body : JSON.stringify(body),
  ]);
const household = (choice: string, column = 'list_alert') =>
  t.as(users.asha, `update public.households set ${column} = $2 where id = $1`, [home, choice]);
const mine = (user: string, listChoice: string | null, billChoice: string | null = null) =>
  call(user, 'public.set_my_alerts($1, $2, $3)', [home, listChoice, billChoice]);
const devices = async () => (await sql('select token from private.push_devices order by token')).map((d) => d.token);

before(async () => {
  t = await createTestDb();
});

// Asha is admin of Home, in Berlin (two hours ahead of UTC in June); Ben and Cara are members;
// Dan is an outsider. Everybody has a phone.
beforeEach(async () => {
  await t.db.exec(`delete from public.households; delete from private.push_devices; delete from private.push_requests;
    delete from private.push_tickets; delete from net._http_response;`);
  for (const name of ['asha', 'ben', 'cara', 'dan']) {
    users[name] = await t.addUser(name);
    await call(name, 'public.register_device($1)', [phone(name)]);
  }
  home = await call('asha', `public.create_household('Home', 'EUR', 'Europe/Berlin')`);
  const code = await call('asha', 'public.create_invite($1)', [home]);
  for (const name of ['ben', 'cara']) await call(name, 'public.join_household($1)', [code]);
  for (const p of (await call('asha', 'public.household_money($1)', [home])).people) people[p.name] = p.id;
  await requests();
});

describe('the list', () => {
  test('anybody adds, changes, ticks off, puts back and removes', async () => {
    const milk = await add('ben', ' Milk ', undefined, '2 packets');
    assert.deepEqual((await list('cara')).open.map((i: Row) => [i.name, i.amount, i.by]), [['Milk', '2 packets', people.ben]]);
    await call('cara', 'public.edit_list_item($1, $2, $3)', [milk, 'Oat milk', '1']);
    await call('asha', 'public.set_got($1, true)', [milk]);
    const { open, got } = await list();
    assert.deepEqual([open, got.map((i: Row) => [i.name, i.by])], [[], [['Oat milk', people.asha]]]);
    await call('ben', 'public.set_got($1, false)', [milk]);
    assert.deepEqual(await names(), ['Oat milk']);
    await call('cara', 'public.remove_from_list($1)', [milk]);
    assert.deepEqual(await list(), { open: [], got: [] });
  });

  test('the same thing is on the list once, but can come back after it is bought', async () => {
    const milk = await add('ben', 'Milk');
    await assert.rejects(add('cara', ' milk '), /on_the_list/);
    const eggs = await add('cara', 'Eggs');
    await assert.rejects(call('cara', 'public.edit_list_item($1, $2, $3)', [eggs, 'MILK', '']), /on_the_list/);
    await call('ben', 'public.set_got($1, true)', [milk]);
    await add('cara', 'Milk');
    await assert.rejects(call('ben', 'public.set_got($1, false)', [milk]), /on_the_list/);
  });

  test('a retried save adds nothing twice, and the first person to tick got it', async () => {
    const id = randomUUID();
    await add('ben', 'Milk', undefined, '', id);
    await add('ben', 'Milk', undefined, '', id);
    assert.deepEqual(await names(), ['Milk']);
    await call('asha', 'public.set_got($1, true)', [id]);
    await call('cara', 'public.set_got($1, true)', [id]);
    assert.equal((await list()).got[0].by, people.asha);
  });

  test('outsiders see and change nothing', async () => {
    const milk = await add('ben', 'Milk');
    assert.deepEqual(await list('dan'), { open: [], got: [] });
    await assert.rejects(call('dan', 'public.add_to_list($1, $2, $3)', [home, randomUUID(), 'X']), /not_allowed/);
    await assert.rejects(call('dan', 'public.set_got($1, true)', [milk]), /list_item_gone/);
    await assert.rejects(call('dan', 'public.edit_list_item($1, $2, $3)', [milk, 'X', '']), /list_item_gone/);
    await call('dan', 'public.remove_from_list($1)', [milk]);
    await assert.rejects(call('dan', 'public.set_my_alerts($1, $2, $3)', [home, 'off', null]), /not_allowed/);
    assert.deepEqual(await names(), ['Milk']);
    await assert.rejects(t.as(users.ben, 'delete from public.list_items'), /permission denied/);
    await assert.rejects(t.asAnon('select public.household_list($1)', [home]), /permission denied/);
  });

  test('bought items are tidied away after a month', async () => {
    const milk = await add('ben', 'Milk');
    await call('ben', 'public.set_got($1, true)', [milk]);
    await sql(`update public.list_items set got_at = '2026-06-10'`);
    await tick('2026-07-09T00:00:00Z');
    assert.equal((await sql('select 1 from public.list_items')).length, 1);
    await tick('2026-07-11T00:00:00Z');
    assert.equal((await sql('select 1 from public.list_items')).length, 0);
  });
});

describe('when people hear about the list', () => {
  test('straight away: everybody but the person who added it, once', async () => {
    await add('ben', 'Milk', '2026-06-10T20:00:00Z', '2 packets');
    assert.deepEqual(await tick('2026-06-10T20:00:30Z'), []);
    assert.deepEqual(await tick('2026-06-10T20:01:00Z'), ['asha: ben added Milk (2 packets)', 'cara: ben added Milk (2 packets)']);
    assert.deepEqual(await tick('2026-06-10T20:02:00Z'), []);
  });

  test('things added one after another come in one message, but never wait more than five minutes', async () => {
    await mine('cara', 'off');
    for (const minute of [0, 1, 2, 3, 4, 5]) {
      await add('ben', `Item ${minute}`, `2026-06-10T20:0${minute}:00Z`);
      const sent = await tick(`2026-06-10T20:0${minute}:30Z`);
      assert.deepEqual(sent, minute < 5 ? [] : ['asha: ben added Item 0, Item 1, Item 2, Item 3, Item 4, Item 5'], `${minute}`);
    }
  });

  test('after a while: counted from the first item, and the person who added it is reminded too', async () => {
    await household('+90');
    await add('ben', 'Milk', '2026-06-10T20:00:00Z');
    await add('cara', 'Eggs', '2026-06-10T21:00:00Z');
    assert.deepEqual(await tick('2026-06-10T21:29:00Z'), []);
    const all = ['asha: Milk, Eggs', 'ben: Milk, Eggs', 'cara: Milk, Eggs'];
    assert.deepEqual(await tick('2026-06-10T21:30:00Z'), all);
  });

  test('at a set time: added at night, told the next morning by the clock at home', async () => {
    await household('09:00');
    await add('ben', 'Milk', '2026-06-10T21:30:00Z'); // 23:30 in Berlin
    await add('ben', 'Eggs', '2026-06-10T22:30:00Z'); // 00:30 the next day
    assert.deepEqual(await tick('2026-06-11T06:59:00Z'), []);
    assert.deepEqual(await tick('2026-06-11T07:00:00Z'), ['asha: ben added Milk, Eggs', 'ben: Milk, Eggs', 'cara: ben added Milk, Eggs']);
    await add('ben', 'Rice', '2026-06-11T07:00:00Z'); // exactly 09:00: tomorrow's
    assert.deepEqual(await tick('2026-06-11T20:00:00Z'), []);
    assert.equal((await tick('2026-06-12T07:00:00Z')).length, 3);
  });

  test('nine in the morning stays nine when the clocks change', async () => {
    await household('09:00');
    await add('ben', 'Milk', '2026-10-24T20:00:00Z'); // summer time ends that night
    assert.deepEqual(await tick('2026-10-25T07:59:00Z'), []);
    assert.equal((await tick('2026-10-25T08:00:00Z')).length, 3);
  });

  test('each person can choose differently, or hear nothing', async () => {
    await household('09:00');
    await mine('cara', 'now');
    await mine('asha', 'off');
    await add('ben', 'Milk', '2026-06-10T20:00:00Z');
    assert.deepEqual(await tick('2026-06-10T20:01:00Z'), ['cara: ben added Milk']);
    await mine('asha', null); // too late for this one
    assert.deepEqual(await tick('2026-06-11T07:00:00Z'), ['ben: Milk']);
  });

  test('nothing is said about what was bought or removed in the meantime', async () => {
    await household('+60');
    const milk = await add('ben', 'Milk');
    const eggs = await add('ben', 'Eggs');
    await call('cara', 'public.set_got($1, true)', [milk]);
    await call('cara', 'public.remove_from_list($1)', [eggs]);
    assert.deepEqual(await tick('2026-06-11T00:00:00Z'), []);
  });

  test('something ticked off by mistake and put back is still announced', async () => {
    await household('09:00');
    const milk = await add('ben', 'Milk');
    await call('cara', 'public.set_got($1, true)', [milk]);
    await tick('2026-06-10T21:00:00Z');
    await call('cara', 'public.set_got($1, false)', [milk]);
    assert.deepEqual(await tick('2026-06-11T07:00:00Z'), ['asha: ben added Milk', 'ben: Milk', 'cara: ben added Milk']);
  });

  test('somebody who left hears nothing, and somebody new is not told about old items', async () => {
    await household('+60');
    await add('ben', 'Milk');
    await call('cara', 'public.leave_household($1)', [home]);
    await call('dan', 'public.join_household($1)', [await call('asha', 'public.create_invite($1)', [home])]);
    assert.deepEqual(await tick('2026-06-11T00:00:00Z'), ['asha: ben added Milk', 'ben: Milk']);
  });

  test('a long list is cut short, and opens the list when tapped', async () => {
    for (let i = 10; i < 23; i++) await add('ben', `Item ${i}`);
    await sql('select private.send_alerts($1)', ['2026-06-10T21:00:00Z']);
    const [message] = (await requests())[0].body;
    assert.match(message.body, /^ben added Item 10, .*, Item 19 and 3 more$/);
    assert.equal(message.title, 'Grocery list · Home');
    assert.equal(message.data.url, `/household/${home}/groceries`);
    assert.equal(message.channelId, 'groceries');
  });

  test('only admins change the household choice, and nonsense is refused', async () => {
    assert.equal((await t.as(users.ben, `update public.households set list_alert = 'off' where id = $1`, [home])).affected, 0);
    for (const bad of ['later', '+0', '+99999', '9:00', '24:00', '09:60', '']) {
      await assert.rejects(household(bad), /violates check/, bad);
      await assert.rejects(mine('ben', bad), /violates check/, bad);
    }
    await assert.rejects(household('now', 'bill_alert'), /violates check/);
  });
});

describe('when people hear about bills', () => {
  const bill = (title: string, extra: Row = {}, id: string = randomUUID()) =>
    call('asha', 'public.save_recurring_bill($1, $2, $3::jsonb)', [
      home, id, JSON.stringify({ title, amount: '10', every: 1, unit: 'month', next_due: '2026-06-11', people: [], ...extra }),
    ]).then(() => id);

  test('on the day, at the chosen time, once for each due date', async () => {
    const wifi = await bill('Wi-Fi');
    await bill('Rent', { next_due: '2026-07-01' });
    await mine('ben', null, '18:30');
    await mine('cara', null, 'off');
    assert.deepEqual(await tick('2026-06-11T06:59:00Z'), []);
    assert.deepEqual(await tick('2026-06-11T07:00:00Z'), ['asha: Wi-Fi']);
    assert.deepEqual(await tick('2026-06-11T16:30:00Z'), ['ben: Wi-Fi']);
    assert.deepEqual(await tick('2026-06-12T16:30:00Z'), []);
    await call('asha', 'public.skip_recurring_bill($1, $2)', [wifi, '2026-06-11']);
    assert.deepEqual(await tick('2026-07-11T16:30:00Z'), ['asha: Rent, Wi-Fi', 'ben: Rent, Wi-Fi']);
  });

  test('only people who share or pay it are told', async () => {
    await bill('Gym', { people: [people.ben], payer: people.cara });
    assert.deepEqual(await tick('2026-06-11T07:00:00Z'), ['ben: Gym', 'cara: Gym']);
  });

  test('somebody without a phone is told once they have one', async () => {
    await call('ben', 'public.forget_device($1)', [phone('ben')]);
    await bill('Wi-Fi');
    assert.deepEqual(await tick('2026-06-11T07:00:00Z'), ['asha: Wi-Fi', 'cara: Wi-Fi']);
    await call('ben', 'public.register_device($1)', [phone('ben')]);
    assert.deepEqual(await tick('2026-06-11T08:00:00Z'), ['ben: Wi-Fi']);
  });
});

describe('phones', () => {
  test('a phone belongs to whoever signed in last, and only they can remove it', async () => {
    await call('ben', 'public.register_device($1)', [phone('asha')]);
    await call('asha', 'public.forget_device($1)', [phone('asha')]);
    await mine('cara', 'off');
    await add('asha', 'Milk');
    assert.deepEqual(await tick('2026-06-10T21:00:00Z'), ['asha: asha added Milk', 'ben: asha added Milk']); // both Ben's now
  });

  test('addresses are secret, checked, and at most ten each', async () => {
    await assert.rejects(t.as(users.asha, 'select * from private.push_devices'), /permission denied/);
    await assert.rejects(call('asha', `public.register_device('https://example.test')`), /violates check/);
    for (let i = 0; i < 12; i++) await call('asha', 'public.register_device($1)', [phone(`extra${i}`)]);
    const own = await sql('select token from private.push_devices where user_id = $1', [users.asha]);
    assert.equal(own.length, 10);
    assert.ok(own.some((d) => d.token === phone('extra11')));
  });
});

describe('talking to Expo', () => {
  /** Ben adds milk; Asha and Cara are told in one request, whose number is returned. */
  async function send() {
    await add('ben', 'Milk');
    await sql('select private.send_alerts($1)', ['2026-06-10T20:01:00Z']);
    const [request, ...rest] = await requests();
    assert.equal(rest.length, 0);
    return { id: request.id, to: request.body.map((m: Row) => m.to) as string[] };
  }

  test('a phone without the app is forgotten, whether Expo says so at once or later', async () => {
    const { id, to } = await send();
    await reply(id, 200, { data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }, { status: 'ok', id: 'ticket' }] });
    await run('2026-06-10T20:02:00Z');
    assert.ok(!(await devices()).includes(to[0]));
    await run('2026-06-10T20:16:00Z');
    assert.equal((await requests()).length, 0);
    await sql('select private.send_alerts($1)', ['2026-06-10T20:17:00Z']);
    const [ask] = await requests();
    assert.match(ask.url, /getReceipts$/);
    assert.deepEqual(ask.body, { ids: ['ticket'] });
    await reply(ask.id, 200, { data: { ticket: { status: 'error', details: { error: 'DeviceNotRegistered' } } } });
    await run('2026-06-10T20:18:00Z');
    assert.deepEqual(await devices(), [phone('ben'), phone('dan')]);
    assert.equal((await sql('select 1 from private.push_requests union all select 1 from private.push_tickets')).length, 0);
  });

  test('when Expo is busy or unreachable it is tried again, less and less often, then given up', async () => {
    let { id } = await send();
    let minute = 2;
    const at = () => new Date(Date.parse('2026-06-10T20:00:00Z') + minute * 60_000).toISOString();
    const both = ['asha: ben added Milk', 'cara: ben added Milk'];
    for (const [status, wait] of [[503, 1], [429, 2], [null, 4], [500, 8]] as const) {
      await reply(id, status);
      assert.deepEqual(await run(at()), []);
      minute += wait - 1;
      if (wait > 1) assert.deepEqual(await run(at()), [], `too soon after ${status}`);
      minute += 1;
      assert.deepEqual(await run(at()), both, `after ${status}`);
      id = seen;
      minute += 1;
    }
    await reply(id, 500);
    await run(at());
    assert.equal((await sql('select 1 from private.push_requests')).length, 0);
  });

  test('a request that was lost is sent again', async () => {
    await send();
    assert.deepEqual(await run('2026-06-10T20:10:00Z'), []);
    await run('2026-06-10T20:12:00Z');
    assert.equal((await run('2026-06-10T20:13:00Z')).length, 2);
  });

  test('a refusal or a garbled reply is dropped, and later messages still go out', async () => {
    const { id } = await send();
    await reply(id, 200, '<html>');
    await run('2026-06-10T20:02:00Z');
    await add('ben', 'Eggs', '2026-06-10T20:03:00Z');
    assert.equal((await run('2026-06-10T20:04:00Z')).length, 2);
    await reply(seen, 400, { errors: [{ code: 'BAD' }] });
    await run('2026-06-10T20:05:00Z');
    assert.equal((await sql('select 1 from private.push_requests')).length, 0);
  });

  test('at most 100 messages go in one request', async () => {
    await sql(`select private.push((select jsonb_agg(jsonb_build_object('to', n)) from generate_series(1, 250) n), now())`);
    assert.deepEqual((await requests()).map((r) => r.body.length), [100, 100, 50]);
  });

  test('the job runs every minute, and nobody can start it themselves', async () => {
    const jobs = await sql('select * from cron.job order by jobname');
    assert.deepEqual([jobs[0].schedule, jobs[0].command], ['* * * * *', 'select private.send_alerts()']);
    await assert.rejects(t.as(users.asha, 'select private.send_alerts()'), /permission denied/);
  });
});
