import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';

import { createTestDb, type TestDb } from './harness.ts';

let t: TestDb;
let home: string;
const users: Record<string, string> = {}; // name -> user id

const call = async (user: string, sql: string, params: unknown[] = []) =>
  (await t.as(users[user], `select ${sql} as v`, params)).rows[0].v;
const create = (user: string, name: string) => call(user, `public.create_household($1, 'EUR', 'UTC')`, [name]) as Promise<string>;
const join = async (user: string, household: string, admin = 'asha') =>
  call(user, 'public.join_household($1)', [await call(admin, 'public.create_invite($1)', [household])]);
const ending = (user: string) => call(user, 'public.account_ending()');
const remove = (user: string) => call(user, 'public.delete_account()');
const exists = async (table: string, id: string) => (await t.db.query(`select 1 from ${table} where id = $1`, [id])).rows.length === 1;
/** Puts a file in storage, whether or not an expense still knows about it. */
async function store(bucket: string, folder: string, owner: string) {
  const path = `${folder}/${randomUUID()}/${randomUUID()}.jpg`;
  await t.db.query(`insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3)`, [bucket, path, users[owner]]);
  return path;
}
const unstore = async (user: string, path: string) =>
  (await t.as(users[user], `delete from storage.objects where name = $1 returning name`, [path])).rows.length;

before(async () => {
  t = await createTestDb();
});

// Asha is the only admin of a home with Ben and Cara. Ben joined first.
beforeEach(async () => {
  for (const name of ['asha', 'ben', 'cara']) users[name] = await t.addUser(name);
  home = await create('asha', 'Maple Street');
  await join('ben', home);
  await join('cara', home);
  await t.db.query(`update public.household_members set joined_at = now() - interval '1 day' where user_id = $1`, [users.ben]);
});

describe('what would happen', () => {
  test('names households that go, and who takes over the others', async () => {
    await create('asha', 'Studio');
    assert.deepEqual(await ending('asha'), { deleted: ['Studio'], handed_over: [{ name: 'Maple Street', to: 'ben' }], files: [] });
  });

  test('nothing is handed over by a member, or while there is another admin', async () => {
    assert.deepEqual(await ending('ben'), { deleted: [], handed_over: [], files: [] });
    await call('asha', `public.set_member_role($1, $2, 'admin')`, [home, users.cara]);
    assert.deepEqual((await ending('asha')).handed_over, []);
  });

  test('the person named is the one who becomes admin', async () => {
    const [{ to }] = (await ending('asha')).handed_over;
    await remove('asha');
    const { rows } = await t.db.query<any>(
      `select p.display_name from public.household_members m join public.profiles p on p.id = m.user_id where m.household_id = $1 and m.role = 'admin'`,
      [home],
    );
    assert.deepEqual(rows, [{ display_name: to }]);
  });
});

describe('deleting an account', () => {
  test('removes the login and only that one', async () => {
    const studio = await create('asha', 'Studio');
    await remove('asha');
    assert.equal(await exists('auth.users', users.asha), false);
    assert.equal(await exists('public.profiles', users.asha), false);
    assert.equal(await exists('public.households', studio), false);
    assert.equal(await exists('public.households', home), true);
    assert.equal(await exists('auth.users', users.ben), true);
    assert.equal(await exists('auth.users', users.cara), true);
  });

  test('keeps shared bills right for everybody else, with the name on them', async () => {
    const people = (await call('asha', 'public.household_money($1)', [home])).people as { id: string; name: string }[];
    const id = (name: string) => people.find((p) => p.name === name)!.id;
    const body = {
      title: 'Dinner', spent_on: '2026-12-01', bill_discount: '0', tax: '0', tip: '0',
      items: [{ name: 'Dinner', price: '30.00', discount: '0', people: [id('asha'), id('ben')] }],
      payers: [{ person: id('asha'), amount: '30.00' }],
      shares: [{ person: id('asha'), amount: '15.00' }, { person: id('ben'), amount: '15.00' }],
    };
    await call('asha', 'public.save_expense($1, $2, $3::jsonb, null)', [home, randomUUID(), JSON.stringify(body)]);
    const balances = async () =>
      (await call('ben', 'public.household_money($1)', [home])).people.map((p: any) => [p.name, p.balance]).sort();
    const earlier = await balances();
    await remove('asha');
    assert.deepEqual(await balances(), earlier);
  });

  test('works when a trip is over', async () => {
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const alone = await call('ben', `public.create_trip('Rome', 'EUR', 'UTC', $1, $2)`, [day(-5), day(1)]);
    await call('ben', `public.add_store($1, 'Lidl')`, [alone]);
    await t.db.query(`update public.households set ends_on = $1 where id = $2`, [day(-2), alone]);
    await remove('ben');
    assert.equal(await exists('public.households', alone), false);
  });

  test('needs somebody signed in', async () => {
    await assert.rejects(t.asAnon('select public.delete_account()'), /permission denied/);
    await assert.rejects(t.asAnon('select public.account_ending()'), /permission denied/);
    await assert.rejects(t.as('', 'select public.delete_account()'), /not_signed_in/);
  });
});

describe('files', () => {
  test('nobody else could reach have to go first, and the owner can remove them', async () => {
    const studio = await create('asha', 'Studio');
    const paths = [await store('bills', studio, 'asha'), await store('personal-bills', users.asha, 'asha')];
    assert.deepEqual((await ending('asha')).files.map((f: any) => f.path), paths);
    await assert.rejects(remove('asha'), /files_left/);
    assert.equal(await exists('auth.users', users.asha), true);
    for (const path of paths) assert.equal(await unstore('asha', path), 1);
    await remove('asha');
    assert.equal(await exists('auth.users', users.asha), false);
  });

  test('of a household that stays, and of other people, are left alone', async () => {
    await store('bills', home, 'asha');
    await store('personal-bills', users.ben, 'ben');
    assert.deepEqual((await ending('asha')).files, []);
    await remove('asha');
    assert.equal((await t.db.query(`select 1 from storage.objects where split_part(name, '/', 1) in ($1, $2)`, [home, users.ben])).rows.length, 2);
  });
});
