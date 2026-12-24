import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';

import { createTestDb, type TestDb } from './harness.ts';

let t: TestDb;
let owner: string;
let asha: string;
let ben: string;
let home: string;

const call = async (who: string, name: string, params: unknown[] = []) =>
  (await t.as(who, `select public.${name}(${params.map((_, i) => `$${i + 1}`).join(', ')}) as v`, params)).rows[0].v;
const signUp = (data: object, email = `${randomUUID()}@example.test`) =>
  t.db.query(`insert into auth.users (email, raw_user_meta_data) values ($1, $2)`, [email, JSON.stringify(data)]);
const exists = async (id: string) => (await t.db.query(`select 1 from auth.users where id = $1`, [id])).rows.length === 1;
const store = async (bucket: string, folder: string, size = 1000) => {
  const path = `${folder}/${randomUUID()}/bill.jpg`;
  await t.db.query(`insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3)`, [bucket, path, JSON.stringify({ size })]);
  return path;
};
const filesSeenBy = async (who: string) => (await t.as(who, `select name from storage.objects order by name`)).rows.map((r) => r.name);
const removeFile = async (who: string, path: string) => (await t.as(who, `delete from storage.objects where name = $1`, [path])).affected;

before(async () => {
  t = await createTestDb();
});

beforeEach(async () => {
  await t.db.exec(`delete from storage.objects; delete from auth.users; delete from public.households;
    delete from private.invited_emails; delete from private.app_codes`);
  [owner, asha, ben] = [await t.addUser('Owner'), await t.addUser('Asha'), await t.addUser('Ben')];
  await t.db.query(`update auth.users set raw_app_meta_data = '{"provider": "email", "app_admin": true}' where id = $1`, [owner]);
  home = await call(asha, 'create_household', ['Home', 'EUR', 'UTC']);
});

describe('who is the app admin', () => {
  const everything: [string, unknown[]][] = [
    ['app_overview', []],
    ['app_people', ['']],
    ['app_person', [randomUUID()]],
    ['app_delete_person', [randomUUID()]],
    ['app_invitations', []],
    ['app_invite_email', ['a@example.test']],
    ['app_uninvite_email', ['a@example.test']],
    ['app_create_code', [1]],
    ['app_cancel_code', ['X']],
    ['app_cancel_household_code', [randomUUID()]],
    ['app_report', ['2026-12-01']],
  ];

  test('covers every function there is', async () => {
    const { rows } = await t.db.query<{ proname: string }>(
      `select proname from pg_proc where pronamespace = 'public'::regnamespace and proname like 'app\\_%' order by 1`,
    );
    assert.deepEqual(rows.map((r) => r.proname), everything.map(([name]) => name).sort());
  });

  test('nobody else, not even the admin of a household', async () => {
    for (const [name, params] of everything) {
      await assert.rejects(call(asha, name, params), /not_app_admin/, name);
      const slots = params.map((_, i) => `$${i + 1}`).join(', ');
      await assert.rejects(t.asAnon(`select public.${name}(${slots})`, params), /permission denied/, name);
    }
  });

  test('is not something people can say about themselves', async () => {
    await t.db.query(`update auth.users set raw_user_meta_data = '{"app_admin": true}' where id = $1`, [asha]);
    await assert.rejects(call(asha, 'app_overview'), /not_app_admin/);
    for (const mark of ['"true"', '1', 'null', 'false']) {
      await t.db.query(`update auth.users set raw_app_meta_data = $1 where id = $2`, [`{"app_admin": ${mark}}`, asha]);
      await assert.rejects(call(asha, 'app_overview'), /not_app_admin/, mark);
    }
  });

  test('ends as soon as the mark is taken away', async () => {
    await call(owner, 'app_overview');
    await t.db.query(`update auth.users set raw_app_meta_data = '{}' where id = $1`, [owner]);
    await assert.rejects(call(owner, 'app_overview'), /not_app_admin/);
  });

  test('gives no way into anybody’s household, money or files', async () => {
    await store('bills', home);
    await store('personal-bills', asha);
    assert.deepEqual(await filesSeenBy(owner), []);
    assert.equal(JSON.stringify(await call(owner, 'household_money', [home])).includes('Asha'), false);
    assert.deepEqual(await call(owner, 'household_money', [home]), await call(owner, 'household_money', [randomUUID()]));
    for (const table of ['households', 'expenses', 'personal_expenses']) {
      assert.equal((await t.as(owner, `select * from public.${table}`)).rows.length, 0, table);
    }
    for (const table of ['people', 'app_codes', 'invited_emails', 'leaving']) {
      await assert.rejects(t.as(owner, `select * from private.${table}`), /permission denied/, table);
    }
  });
});

describe('the overview', () => {
  test('counts people, households and storage', async () => {
    await call(ben, 'create_trip', ['Rome', 'EUR', 'UTC', '2099-01-01', '2099-01-05']);
    await store('bills', home, 1500);
    await store('personal-bills', asha, 500);
    await t.db.query(`update auth.users set email_confirmed_at = now(), created_at = now() - interval '40 days' where id <> $1`, [ben]);
    await t.db.query(`update auth.users set last_sign_in_at = now() - interval '60 days'`);
    await t.db.query(`insert into auth.sessions (user_id) values ($1)`, [asha]);
    const { database_bytes, ...rest } = await call(owner, 'app_overview');
    assert.ok(database_bytes > 0);
    assert.deepEqual(rest, { people: 3, unconfirmed: 1, new: 1, active: 1, households: 1, trips: 1, files: 2, file_bytes: 2000 });
  });

  test('works while there is nothing stored', async () => {
    assert.equal((await call(owner, 'app_overview')).file_bytes, 0);
  });
});

describe('people', () => {
  test('are found by name or email address', async () => {
    const names = async (search: string) => (await call(owner, 'app_people', [search])).map((p: any) => p.name).sort();
    assert.deepEqual(await names(''), ['Asha', 'Ben', 'Owner']);
    assert.deepEqual(await names(' ASHA '), ['Asha']);
    assert.deepEqual(await names('ben-'), ['Ben']);
    assert.deepEqual(await names('%'), []);
  });

  test('show what deleting them would do', async () => {
    await t.db.query(`insert into public.household_members (household_id, user_id) values ($1, $2)`, [home, ben]);
    await call(asha, 'create_household', ['Studio', 'EUR', 'UTC']);
    const person = await call(owner, 'app_person', [asha]);
    assert.deepEqual([person.name, person.households, person.alone_in, person.hands_over], ['Asha', 2, 1, 1]);
    await assert.rejects(call(owner, 'app_person', [randomUUID()]), /person_gone/);
  });
});

describe('deleting somebody', () => {
  test('removes the account, and hands their household on', async () => {
    await t.db.query(`insert into public.household_members (household_id, user_id) values ($1, $2)`, [home, ben]);
    assert.deepEqual(await call(owner, 'app_delete_person', [asha]), []);
    assert.equal(await exists(asha), false);
    const { rows } = await t.db.query(`select user_id, role from public.household_members where household_id = $1`, [home]);
    assert.deepEqual(rows, [{ user_id: ben, role: 'admin' }]);
    await assert.rejects(call(owner, 'app_delete_person', [asha]), /person_gone/);
  });

  test('never touches an app admin', async () => {
    await assert.rejects(call(owner, 'app_delete_person', [owner]), /app_admin_stays/);
    assert.equal(await exists(owner), true);
  });

  test('waits for the files nobody else could reach, and opens only those', async () => {
    const shared = await call(asha, 'create_household', ['Shared', 'EUR', 'UTC']);
    await t.db.query(`insert into public.household_members (household_id, user_id) values ($1, $2)`, [shared, ben]);
    const kept = [await store('bills', shared), await store('personal-bills', ben)];
    const going = [await store('bills', home), await store('personal-bills', asha)].sort();

    const files = await call(owner, 'app_delete_person', [asha]);
    assert.deepEqual(files.map((f: any) => f.path).sort(), going);
    assert.equal(await exists(asha), true);
    assert.deepEqual(await filesSeenBy(owner), going);
    for (const path of kept) assert.equal(await removeFile(owner, path), 0);
    assert.equal(await removeFile(ben, going[0]), 0);
    for (const path of going) assert.equal(await removeFile(owner, path), 1);
    assert.deepEqual(await call(owner, 'app_delete_person', [asha]), []);
    assert.equal(await exists(asha), false);
    assert.equal((await t.db.query(`select 1 from storage.objects`)).rows.length, 2);
  });

  test('closes the files again if it was not finished', async () => {
    const path = await store('personal-bills', asha);
    await call(owner, 'app_delete_person', [asha]);
    await t.db.query(`update private.leaving set since = now() - interval '11 minutes'`);
    assert.deepEqual(await filesSeenBy(owner), []);
    assert.equal(await removeFile(owner, path), 0);
  });
});

describe('inviting', () => {
  test('an email address lets that person in once, without a code', async () => {
    await call(owner, 'app_invite_email', [' Friend@Example.test ']);
    await call(owner, 'app_invite_email', ['friend@example.test']);
    assert.deepEqual((await call(owner, 'app_invitations')).emails.map((e: any) => e.email), ['friend@example.test']);
    await signUp({}, 'friend@example.test');
    assert.deepEqual((await call(owner, 'app_invitations')).emails, []);
    await assert.rejects(call(owner, 'app_invite_email', ['FRIEND@example.test']), /has_account/);
  });

  test('can be taken back', async () => {
    await call(owner, 'app_invite_email', ['friend@example.test']);
    await call(owner, 'app_uninvite_email', ['friend@example.test']);
    await assert.rejects(signUp({}, 'friend@example.test'), /invalid_invite/);
  });

  test('needs a real address', async () => {
    for (const bad of ['', 'friend', 'a b@example.test', 'a@b', null, `${'a'.repeat(250)}@example.test`]) {
      await assert.rejects(call(owner, 'app_invite_email', [bad]), /bad_email/, String(bad));
    }
  });

  test('with a code works for as many people as it was made for', async () => {
    const code = await call(owner, 'app_create_code', [2]);
    assert.match(code, /^[0-9A-F]{12}$/);
    await signUp({ invite_code: code.toLowerCase().replace(/(.{4})(?=.)/g, '$1-') });
    assert.equal((await call(owner, 'app_invitations')).codes[0].uses_left, 1);
    await signUp({ invite_code: code });
    await assert.rejects(signUp({ invite_code: code }), /invalid_invite/);
    assert.deepEqual((await call(owner, 'app_invitations')).codes, []);
  });

  test('with a code ends when it expires or is cancelled, and joins no household', async () => {
    const code = await call(owner, 'app_create_code', [5]);
    const id = (await t.db.query<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data) values ('x@example.test', $1) returning id`, [JSON.stringify({ invite_code: code })],
    )).rows[0].id;
    await t.db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [id]);
    assert.equal((await t.db.query(`select 1 from public.household_members where user_id = $1`, [id])).rows.length, 0);
    await t.db.query(`update private.app_codes set expires_at = now()`);
    await assert.rejects(signUp({ invite_code: code }), /invalid_invite/);

    const other = await call(owner, 'app_create_code', [5]);
    await call(owner, 'app_cancel_code', [other]);
    await assert.rejects(signUp({ invite_code: other }), /invalid_invite/);
  });

  test('a code is for 1 to 50 people', async () => {
    await assert.rejects(call(owner, 'app_create_code', [51]));
    await call(owner, 'app_create_code', [0]);
    assert.equal((await call(owner, 'app_invitations')).codes[0].uses_left, 1);
  });

  test('shows that a household has a code, not which, and can cancel it', async () => {
    const code = await call(asha, 'create_invite', [home]);
    const shown = await call(owner, 'app_invitations');
    assert.deepEqual(shown.households.map((h: any) => [h.id, h.name]), [[home, 'Home']]);
    assert.ok(!JSON.stringify(shown).includes(code));
    await call(owner, 'app_cancel_household_code', [home]);
    await assert.rejects(signUp({ invite_code: code }), /invalid_invite/);
  });
});
