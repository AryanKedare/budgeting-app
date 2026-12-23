import assert from 'node:assert/strict';
import { before, beforeEach, describe, test } from 'node:test';

import { createTestDb, type TestDb } from './harness.ts';

let t: TestDb;
let asha: string; // admin of Home
let ben: string; // member of Home
let cara: string; // outsider
let home: string;

async function createHousehold(user: string, name: string) {
  const { rows } = await t.as(user, `select public.create_household($1, 'INR', 'Asia/Kolkata') as id`, [name]);
  return rows[0].id as string;
}

async function invite(user: string, household: string) {
  const { rows } = await t.as(user, `select public.create_invite($1) as code`, [household]);
  return rows[0].code as string;
}

const join = (user: string, code: string) => t.as(user, `select public.join_household($1) as id`, [code]);
const setRole = (actor: string, household: string, user: string, role: string) =>
  t.as(actor, `select public.set_member_role($1, $2, $3::public.household_role)`, [household, user, role]);
const remove = (actor: string, household: string, user: string) =>
  t.as(actor, `select public.remove_member($1, $2)`, [household, user]);
const leave = (user: string, household: string) => t.as(user, `select public.leave_household($1)`, [household]);

async function roles(household: string) {
  const { rows } = await t.db.query<{ user_id: string; role: string }>(
    `select user_id, role from public.household_members where household_id = $1`,
    [household],
  );
  return Object.fromEntries(rows.map((r) => [r.user_id, r.role]));
}

// Booting Postgres is slow, so tests share one and each gets its own people and household.
before(async () => {
  t = await createTestDb();
});

beforeEach(async () => {
  asha = await t.addUser('Asha');
  ben = await t.addUser('Ben');
  cara = await t.addUser('Cara');
  home = await createHousehold(asha, 'Home');
  await join(ben, await invite(asha, home));
});

describe('visibility', () => {
  test('signing up creates a profile with the chosen name', async () => {
    const { rows } = await t.as(asha, `select display_name from public.profiles where id = $1`, [asha]);
    assert.equal(rows[0].display_name, 'Asha');
  });

  test('members see the household and each other', async () => {
    const households = await t.as(ben, `select name from public.households`);
    assert.deepEqual(households.rows, [{ name: 'Home' }]);
    const profiles = await t.as(ben, `select display_name from public.profiles order by 1`);
    assert.deepEqual(profiles.rows.map((r) => r.display_name), ['Asha', 'Ben']);
  });

  test('an outsider sees nothing', async () => {
    for (const table of ['households', 'household_members', 'household_invites']) {
      const { rows } = await t.as(cara, `select * from public.${table}`);
      assert.equal(rows.length, 0, table);
    }
    const profiles = await t.as(cara, `select display_name from public.profiles`);
    assert.deepEqual(profiles.rows, [{ display_name: 'Cara' }]);
  });

  test('signed-out callers are refused outright', async () => {
    for (const table of ['profiles', 'households', 'household_members', 'household_invites']) {
      await assert.rejects(t.asAnon(`select * from public.${table}`), /permission denied/, table);
    }
    await assert.rejects(t.asAnon(`select public.create_household('X', 'INR', 'UTC')`), /permission denied/);
  });

  test('every public table has row-level security enabled', async () => {
    const { rows } = await t.db.query(
      `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`,
    );
    assert.deepEqual(rows, []);
  });
});

describe('multiple households', () => {
  test('one person can hold a different role in each household', async () => {
    const parents = await createHousehold(ben, 'Parents');
    const { rows } = await t.as(
      ben,
      `select h.name, m.role from public.households h
       join public.household_members m on m.household_id = h.id and m.user_id = $1 order by h.name`,
      [ben],
    );
    assert.deepEqual(rows, [
      { name: 'Home', role: 'member' },
      { name: 'Parents', role: 'admin' },
    ]);
    // Sharing one household reveals nothing about the other.
    const ashaView = await t.as(asha, `select id from public.households`);
    assert.deepEqual(ashaView.rows, [{ id: home }]);
    assert.equal((await t.as(asha, `select * from public.household_members where household_id = $1`, [parents])).rows.length, 0);
  });

  test('being admin of one household gives no power in another', async () => {
    await createHousehold(ben, 'Parents');
    await assert.rejects(remove(ben, home, asha), /not_admin/);
    await assert.rejects(invite(ben, home), /not_admin/);
  });
});

describe('admin powers', () => {
  test('the creator is admin and people who join are members', async () => {
    assert.deepEqual(await roles(home), { [asha]: 'admin', [ben]: 'member' });
  });

  test('admin can rename the household', async () => {
    await t.as(asha, `update public.households set name = 'Flat 4' where id = $1`, [home]);
    const { rows } = await t.as(ben, `select name from public.households`);
    assert.equal(rows[0].name, 'Flat 4');
  });

  test('admin can change roles and remove people, including other admins', async () => {
    await setRole(asha, home, ben, 'admin');
    assert.equal((await roles(home))[ben], 'admin');
    await remove(asha, home, ben);
    assert.deepEqual(await roles(home), { [asha]: 'admin' });
    assert.equal((await t.as(ben, `select * from public.households`)).rows.length, 0);
  });

  test('admin can delete the household and everything in it', async () => {
    await t.as(asha, `delete from public.households where id = $1`, [home]);
    assert.deepEqual(await roles(home), {});
    assert.equal((await t.db.query(`select * from public.households where id = $1`, [home])).rows.length, 0);
  });

  test('members cannot use any admin power', async () => {
    assert.equal((await t.as(ben, `update public.households set name = 'Mine' where id = $1`, [home])).affected, 0);
    assert.equal((await t.as(ben, `delete from public.households where id = $1`, [home])).affected, 0);
    assert.equal((await t.as(ben, `select * from public.household_invites`)).rows.length, 0);
    await assert.rejects(invite(ben, home), /not_admin/);
    await assert.rejects(setRole(ben, home, ben, 'admin'), /not_admin/);
    await assert.rejects(remove(ben, home, asha), /not_admin/);
  });

  test('nobody can bypass the functions by writing membership rows directly', async () => {
    await assert.rejects(
      t.as(cara, `insert into public.household_members (household_id, user_id, role) values ($1, $2, 'admin')`, [home, cara]),
      /permission denied/,
    );
    await assert.rejects(t.as(ben, `update public.household_members set role = 'admin'`), /permission denied/);
    await assert.rejects(t.as(ben, `delete from public.household_members`), /permission denied/);
  });

  test('admin can change the shared currency, members cannot', async () => {
    const change = `update public.households set currency = $1 where id = $2 returning id`;
    assert.equal((await t.as(ben, change, ['USD', home])).rows.length, 0);
    assert.equal((await t.as(asha, change, ['EUR', home])).rows.length, 1);
    await assert.rejects(t.as(asha, change, ['euros', home]), /check constraint/);
  });

  test('the app can tell whether a delete worked', async () => {
    const del = `delete from public.households where id = $1 returning id`;
    assert.equal((await t.as(ben, del, [home])).rows.length, 0);
    assert.equal((await t.as(asha, del, [home])).rows.length, 1);
  });
});

describe('a household always keeps an admin', () => {
  test('the last admin cannot leave, step down or be removed', async () => {
    await assert.rejects(leave(asha, home), /last_admin/);
    await assert.rejects(setRole(asha, home, asha, 'member'), /last_admin/);
    await assert.rejects(remove(asha, home, asha), /last_admin/);
  });

  test('an admin can leave after handing over', async () => {
    await setRole(asha, home, ben, 'admin');
    await leave(asha, home);
    assert.deepEqual(await roles(home), { [ben]: 'admin' });
  });

  test('a member can leave', async () => {
    await leave(ben, home);
    assert.deepEqual(await roles(home), { [asha]: 'admin' });
  });

  test('deleting the last admin account promotes the longest-standing member', async () => {
    await join(cara, await invite(asha, home));
    await t.db.query(`update public.household_members set joined_at = now() - interval '1 day' where user_id = $1`, [ben]);
    await t.db.query(`delete from auth.users where id = $1`, [asha]);
    assert.deepEqual(await roles(home), { [ben]: 'admin', [cara]: 'member' });
  });

  test('deleting the only person removes the empty household', async () => {
    const solo = await createHousehold(cara, 'Solo');
    await t.db.query(`delete from auth.users where id = $1`, [cara]);
    assert.equal((await t.db.query(`select * from public.households where id = $1`, [solo])).rows.length, 0);
  });
});

describe('invites', () => {
  test('codes work regardless of case, spaces and dashes', async () => {
    const code = await invite(asha, home);
    assert.match(code, /^[0-9A-F]{12}$/);
    const typed = ` ${code.slice(0, 4)}-${code.slice(4, 8)} ${code.slice(8)} `.toLowerCase();
    assert.equal((await join(cara, typed)).rows[0].id, home);
  });

  test('joining twice changes nothing, even for an admin', async () => {
    await join(asha, await invite(asha, home));
    assert.equal((await roles(home))[asha], 'admin');
  });

  test('wrong and expired codes are refused with the same error', async () => {
    const code = await invite(asha, home);
    await assert.rejects(join(cara, 'NOPE'), /invalid_invite/);
    await t.db.query(`update public.household_invites set expires_at = now() - interval '1 minute'`);
    await assert.rejects(join(cara, code), /invalid_invite/);
  });

  test('a new code replaces the old one', async () => {
    const old = await invite(asha, home);
    await invite(asha, home);
    await assert.rejects(join(cara, old), /invalid_invite/);
  });

  test('a removed person cannot return with the old code', async () => {
    const code = await invite(asha, home);
    await remove(asha, home, ben);
    await assert.rejects(join(ben, code), /invalid_invite/);
  });
});

describe('personal currency', () => {
  const currencyOf = async (id: string) =>
    (await t.db.query<{ currency: string }>(`select currency from public.profiles where id = $1`, [id])).rows[0].currency;

  test('comes from sign-up, ignoring nonsense values', async () => {
    const add = async (currency: string) =>
      (await t.db.query<{ id: string }>(
        `insert into auth.users (raw_user_meta_data) values (jsonb_build_object('currency', $1::text)) returning id`,
        [currency],
      )).rows[0].id;
    assert.equal(await currencyOf(await add('INR')), 'INR');
    assert.equal(await currencyOf(await add('rupees; drop')), 'EUR');
  });

  test('each person changes only their own, leaving the household currency alone', async () => {
    const change = `update public.profiles set currency = 'GBP' where id = $1`;
    await t.as(ben, change, [ben]);
    assert.equal((await t.as(ben, change, [asha])).affected, 0);
    assert.equal(await currencyOf(ben), 'GBP');
    assert.equal((await t.as(ben, `select currency from public.households`)).rows[0].currency, 'INR');
  });
});

describe('input checks', () => {
  test('blank names, bad currencies and unknown time zones are refused', async () => {
    await assert.rejects(t.as(asha, `select public.create_household('   ', 'INR', 'UTC')`));
    await assert.rejects(t.as(asha, `select public.create_household('X', 'rupees', 'UTC')`));
    await assert.rejects(t.as(asha, `select public.create_household('X', 'INR', 'Mars/Base')`), /invalid_timezone/);
    await assert.rejects(t.as(asha, `update public.households set timezone = 'Mars/Base'`), /invalid_timezone/);
  });

  test('people can rename only themselves', async () => {
    await t.as(ben, `update public.profiles set display_name = 'Benny' where id = $1`, [ben]);
    assert.equal((await t.as(ben, `update public.profiles set display_name = 'X' where id = $1`, [asha])).affected, 0);
  });
});
