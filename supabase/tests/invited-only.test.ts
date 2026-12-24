import assert from 'node:assert/strict';
import { before, beforeEach, describe, test } from 'node:test';

import { createTestDb, type TestDb } from './harness.ts';

let t: TestDb;
let asha: string;
let home: string;
let code: string;
let count = 0;

/** What Supabase does when somebody signs up, and when they open the link in the email. */
const signUp = async (data: object, email = `new-${++count}@example.test`) =>
  (await t.db.query<{ id: string }>(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [email, JSON.stringify(data)]))
    .rows[0].id;
const confirm = (id: string) => t.db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [id]);
const homesOf = async (id: string) =>
  (await t.db.query<{ household_id: string; role: string }>(`select household_id, role from public.household_members where user_id = $1`, [id])).rows;
const refused = (data: object, email?: string) => assert.rejects(signUp(data, email), /invalid_invite/);

before(async () => {
  t = await createTestDb();
});

beforeEach(async () => {
  asha = await t.addUser('Asha');
  home = (await t.as(asha, `select public.create_household('Home', 'EUR', 'UTC') as id`)).rows[0].id;
  code = (await t.as(asha, `select public.create_invite($1) as code`, [home])).rows[0].code;
});

describe('signing up', () => {
  test('is refused without an invitation', async () => {
    await refused({ display_name: 'Stranger' });
    for (const wrong of ['', ' ', '-', 'ABCD-ABCD-ABCD', null, 7, {}, [code]]) await refused({ invite_code: wrong });
    const { rows } = await t.db.query(`select 1 from public.profiles where display_name = 'Stranger'`);
    assert.equal(rows.length, 0);
  });

  test('works with a household’s code, however it is typed', async () => {
    await signUp({ invite_code: code });
    await signUp({ invite_code: ` ${code.toLowerCase().replace(/(.{4})(?=.)/g, '$1-')} ` });
  });

  test('is refused with a code that expired, was replaced, or was cancelled by removing somebody', async () => {
    const ben = await signUp({ invite_code: code });
    await confirm(ben);
    await t.as(asha, `select public.remove_member($1, $2)`, [home, ben]);
    await refused({ invite_code: code });

    const next = async () => (await t.as(asha, `select public.create_invite($1) as code`, [home])).rows[0].code;
    const old = await next();
    const current = await next();
    await refused({ invite_code: old });
    await t.db.query(`update public.household_invites set expires_at = now() where household_id = $1`, [home]);
    await refused({ invite_code: current });
  });

  test('works once for an invited email address, which is then forgotten', async () => {
    await t.db.query(`insert into private.invited_emails values (' Friend@Example.test ')`);
    await refused({}, 'other@example.test');
    const friend = await signUp({}, 'friend@example.test');
    await confirm(friend);
    assert.deepEqual(await homesOf(friend), []);
    assert.equal((await t.db.query(`select 1 from private.invited_emails where email ilike '%friend%'`)).rows.length, 0);
    await t.db.query(`update auth.users set email = 'moved@example.test' where id = $1`, [friend]);
    await refused({}, 'friend@example.test');
  });
});

describe('the household the code came from', () => {
  test('is joined once the email address is confirmed, as an ordinary member', async () => {
    const ben = await signUp({ invite_code: code, display_name: 'Ben' });
    assert.deepEqual(await homesOf(ben), []);
    await confirm(ben);
    assert.deepEqual(await homesOf(ben), [{ household_id: home, role: 'member' }]);
    const { rows } = await t.as(ben, `select name from public.household_people where user_id = $1`, [ben]);
    assert.deepEqual(rows, [{ name: 'Ben' }]);
  });

  test('is not joined again later, so somebody who was removed stays out', async () => {
    const ben = await signUp({ invite_code: code });
    await confirm(ben);
    await t.as(asha, `select public.remove_member($1, $2)`, [home, ben]);
    await t.db.query(`update public.household_invites set code = $2 where household_id = $1`, [home, code]);
    await confirm(ben);
    assert.deepEqual(await homesOf(ben), []);
  });

  test('can be gone by then: the account still works', async () => {
    const ben = await signUp({ invite_code: code });
    await t.as(asha, `delete from public.households where id = $1`, [home]);
    await confirm(ben);
    assert.deepEqual(await homesOf(ben), []);
  });
});

test('nobody can see or add invited addresses, or try out codes, through the app', async () => {
  for (const sql of [
    `select * from private.invited_emails`,
    `insert into private.invited_emails values ('me@example.test')`,
    `select private.household_of_code('${code}')`,
  ]) {
    await assert.rejects(t.asAnon(sql), /permission denied/);
    await assert.rejects(t.as(asha, sql), /permission denied/);
  }
});
