import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, test } from 'node:test';

import { add, splitBill } from '../../src/lib/money.ts';
import { createTestDb, type TestDb } from './harness.ts';

let t: TestDb;
let home: string;
const users: Record<string, string> = {}; // name -> user id
const people: Record<string, string> = {}; // name -> person in Home's books

type Item = { name: string; price: string; discount: string; people: string[] };
type Payer = { person: string; amount: string; account?: string; account_name?: string };
type Expense = Record<string, unknown> & { items: Item[]; payers: Payer[]; shares: { person: string; amount: string }[] };

/** Builds an expense as the app does, using the real calculator. */
function expense(
  items: [price: string, who: string[], discount?: string][],
  payer: string,
  extra: { bill_discount?: string; tax?: string; tip?: string; account?: string } = {},
): Expense {
  const { account, ...amounts } = { bill_discount: '0', tax: '0', tip: '0', ...extra };
  const lines = items.map(([price, who, discount = '0'], i) => ({
    name: `Item ${i + 1}`,
    price,
    discount,
    people: who.map((name) => people[name]),
  }));
  const split = splitBill({ items: lines, billDiscount: amounts.bill_discount, tax: amounts.tax, tip: amounts.tip }, 'EUR', [people[payer]]);
  return {
    title: 'Dinner',
    spent_on: '2026-01-31',
    ...amounts,
    items: lines,
    payers: [{ person: people[payer], amount: split.total, ...(account && { account }) }],
    shares: split.shares,
  };
}

const save = (user: string, body: Expense, id: string = randomUUID(), version: number | null = null) =>
  t
    .as(users[user], `select public.save_expense($1, $2, $3::jsonb, $4) as version`, [home, id, JSON.stringify(body), version])
    .then((r) => ({ id, version: r.rows[0].version as number }));

const call = async (user: string, sql: string, params: unknown[]) => (await t.as(users[user], `select ${sql} as v`, params)).rows[0].v;
const detail = (user: string, id: string) => call(user, 'public.expense_detail($1)', [id]);
const money = (user: string) => call(user, 'public.household_money($1)', [home]);
const balances = async (user = 'asha'): Promise<Record<string, string>> =>
  Object.fromEntries((await money(user)).people.map((p: any) => [p.name, p.balance]));
const settle = (user: string, from: string, to: string, amount: string, id: string = randomUUID(), account: string | null = null) =>
  t.as(users[user], `select public.save_settlement($1, $2, $3, $4, $5, '2026-02-01', $6)`, [home, id, people[from], people[to], amount, account]);
const addAccount = async (user: string, name: string, shared = true) =>
  (await t.as(users[user], `insert into public.payment_accounts (name, shared) values ($1, $2) returning id`, [name, shared])).rows[0].id as string;

before(async () => {
  t = await createTestDb();
});

// Asha is admin of Home; Ben and Cara are members; Dan is an outsider.
beforeEach(async () => {
  for (const name of ['asha', 'ben', 'cara', 'dan']) users[name] = await t.addUser(name);
  home = (await t.as(users.asha, `select public.create_household('Home', 'EUR', 'UTC') as id`)).rows[0].id;
  const code = (await t.as(users.asha, `select public.create_invite($1) as code`, [home])).rows[0].code;
  for (const name of ['ben', 'cara']) await t.as(users[name], `select public.join_household($1)`, [code]);
  for (const p of (await money('asha')).people) people[p.name] = p.id;
});

describe('saving an expense', () => {
  test('keeps every amount exactly as typed', async () => {
    const { id } = await save('ben', expense([['2.250', ['asha', 'ben']], ['1.999', ['ben'], '0.10']], 'ben', { tax: '0.3' }));
    const saved = await detail('cara', id);
    assert.deepEqual(saved.items.map((i: Item) => [i.price, i.discount]), [['2.250', '0'], ['1.999', '0.10']]);
    assert.equal(saved.tax, '0.3');
    assert.equal(saved.total, '4.449');
    assert.equal(add(...saved.shares.map((s: any) => s.amount)), '4.449');
  });

  test('10.00 between three balances to exactly zero', async () => {
    await save('asha', expense([['10.00', ['asha', 'ben', 'cara']]], 'asha'));
    assert.deepEqual(await balances(), { asha: '6.66', ben: '-3.33', cara: '-3.33' });
  });

  test('accepts splits from the calculator for awkward bills', async () => {
    const everyone = ['asha', 'ben', 'cara'];
    for (let n = 1; n <= 25; n++) {
      await save(
        'ben',
        expense(
          [[`${n * 7}.${String((n * 37) % 100).padStart(2, '0')}`, everyone], ['0.01', ['ben', 'cara']], ['19.99', ['asha'], '3.33']],
          everyone[n % 3],
          { bill_discount: `${n % 5}.17`, tax: '1.13', tip: '0.07' },
        ),
      );
    }
    assert.equal(Number(add(...Object.values(await balances()))), 0);
  });

  test('several people can pay for one bill', async () => {
    const body = expense([['30.00', ['asha', 'ben', 'cara']]], 'asha');
    body.payers = [{ person: people.asha, amount: '20.00' }, { person: people.ben, amount: '10.00' }];
    await save('asha', body);
    assert.deepEqual(await balances(), { asha: '10.00', ben: '0.00', cara: '-10.00' });
  });

  test('retrying a save does not create a second expense', async () => {
    const body = expense([['5.00', ['asha', 'ben']]], 'ben');
    const { id } = await save('ben', body);
    await save('ben', body, id);
    assert.equal((await call('ben', 'public.household_expenses($1)', [home])).length, 1);
    assert.deepEqual(await balances(), { asha: '-2.50', ben: '2.50', cara: '0' });
  });
});

describe('refusing bills that do not add up', () => {
  const broken: [string, (e: Expense) => void, RegExp][] = [
    ['payers one cent short', (e) => { e.payers[0].amount = '8.99'; }, /payers_do_not_match/],
    ['nobody paid', (e) => { e.payers = []; }, /payers_do_not_match/],
    ['shares one cent over', (e) => { e.shares[0].amount = '3.01'; }, /shares_do_not_match/],
    ['shares moved between people', (e) => { e.shares[0].amount = '0.00'; e.shares[1].amount = '6.00'; }, /shares_do_not_match/],
    ['a person on the items left out', (e) => { e.shares.pop(); e.shares[0].amount = '6.00'; }, /shares_do_not_match/],
    ['no items', (e) => { e.items = []; }, /no_items/],
    ['an item for nobody', (e) => { e.items[0].people = []; }, /item_needs_people/],
    ['a negative price', (e) => { e.items[0].price = '-9.00'; }, /amount_check/],
    ['a price that is not a number', (e) => { e.items[0].price = 'NaN'; }, /amount_check/],
    ['an item discount above its price', (e) => { e.items[0].discount = '10.00'; e.tip = '10.00'; }, /discount_too_big/],
    ['a bill discount above the bill', (e) => { e.bill_discount = '9.01'; }, /discount_too_big/],
    ['a blank title', (e) => { e.title = '  '; }, /check constraint/],
  ];
  for (const [name, change, error] of broken) {
    test(name, async () => {
      const body = expense([['9.00', ['asha', 'ben', 'cara']]], 'asha');
      change(body);
      await assert.rejects(save('asha', body), error);
      assert.equal((await call('asha', 'public.household_expenses($1)', [home])).length, 0);
    });
  }

  test('people from outside the household', async () => {
    const other = (await t.as(users.dan, `select public.create_household('Other', 'EUR', 'UTC') as id`)).rows[0].id;
    people.dan = (await call('dan', 'public.household_money($1)', [other])).people[0].id;
    await assert.rejects(save('asha', expense([['9.00', ['asha', 'dan']]], 'asha')), /unknown_person/);
    await assert.rejects(save('asha', expense([['9.00', ['asha']]], 'dan')), /unknown_person/);
  });
});

describe('who can do what', () => {
  test('outsiders can neither see nor change anything', async () => {
    const { id } = await save('asha', expense([['9.00', ['asha', 'ben']]], 'asha'));
    await settle('ben', 'ben', 'asha', '1.00');
    await addAccount('ben', 'HDFC card');
    for (const table of ['household_people', 'expenses', 'expense_items', 'expense_item_people', 'expense_payers', 'expense_shares', 'expense_attachments', 'settlements', 'payment_accounts']) {
      assert.equal((await t.as(users.dan, `select * from public.${table}`)).rows.length, 0, table);
    }
    assert.equal(await detail('dan', id), null);
    assert.deepEqual((await money('dan')).people, []);
    await assert.rejects(save('dan', expense([['9.00', ['asha']]], 'asha')), /not_allowed/);
    await assert.rejects(call('dan', 'public.delete_expense($1)', [id]), /not_your_expense/);
    await assert.rejects(settle('dan', 'ben', 'asha', '1.00'), /not_your_payment/);
  });

  test('an expense can be changed by whoever added it and by admins, nobody else', async () => {
    const { id, version } = await save('ben', expense([['9.00', ['asha', 'ben']]], 'ben'));
    const change = expense([['12.00', ['asha', 'ben']]], 'ben');
    await assert.rejects(save('cara', change, id, version), /not_your_expense/);
    await assert.rejects(call('cara', 'public.delete_expense($1)', [id]), /not_your_expense/);
    assert.equal((await save('asha', change, id, version)).version, 2);
    assert.equal((await detail('ben', id)).total, '12.00');
    await call('asha', 'public.delete_expense($1)', [id]);
    assert.deepEqual(await balances(), { asha: '0', ben: '0', cara: '0' });
  });

  test('saving over a newer version is refused instead of losing it', async () => {
    const body = expense([['9.00', ['asha', 'ben']]], 'ben');
    const { id } = await save('ben', body);
    await save('asha', body, id, 1);
    await assert.rejects(save('ben', body, id, 1), /changed_elsewhere/);
    await assert.rejects(save('ben', body, id), /changed_elsewhere/);
    await assert.rejects(save('ben', body, randomUUID(), 1), /expense_gone/);
  });

  test('nothing can be written around the functions', async () => {
    await save('asha', expense([['9.00', ['asha', 'ben']]], 'asha'));
    for (const sql of [
      `update public.expenses set total = 1`,
      `update public.expense_shares set amount = 0`,
      `delete from public.expense_payers`,
      `delete from public.settlements`,
      `update public.household_people set name = 'x'`,
      `insert into public.payment_accounts (owner_id, name) values ('${users.ben}', 'x')`,
    ]) {
      await assert.rejects(t.as(users.asha, sql), /permission denied/, sql);
    }
  });

  test('signed-out callers have no access to any table or function', async () => {
    const { rows } = await t.db.query(`
      select oid::regclass::text as name from pg_class
      where relnamespace = 'public'::regnamespace and relkind = 'r' and has_table_privilege('anon', oid, 'select, insert, update, delete')
      union all
      select oid::regprocedure::text from pg_proc
      where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and has_function_privilege('anon', oid, 'execute')`);
    assert.deepEqual(rows, []);
  });
});

describe('payment accounts', () => {
  test('housemates see and can use shared accounts, but not private ones', async () => {
    const card = await addAccount('ben', 'HDFC card');
    const secret = await addAccount('ben', 'Savings', false);
    assert.deepEqual((await money('asha')).accounts.map((a: any) => a.name), ['HDFC card']);
    assert.equal((await money('ben')).accounts.length, 2);
    const { id } = await save('asha', expense([['9.00', ['asha', 'ben']]], 'ben', { account: card }));
    assert.equal((await detail('cara', id)).payers[0].account_name, 'HDFC card');
    await assert.rejects(save('asha', expense([['9.00', ['ben']]], 'ben', { account: secret })), /wrong_account/);
  });

  test("a payer cannot be recorded with somebody else's account", async () => {
    const card = await addAccount('ben', 'Ben card');
    await assert.rejects(save('asha', expense([['9.00', ['ben']]], 'asha', { account: card })), /wrong_account/);
  });

  test('an admin editing keeps a private account the owner chose', async () => {
    const secret = await addAccount('ben', 'Savings', false);
    const body = expense([['9.00', ['ben']]], 'ben', { account: secret });
    const { id } = await save('ben', body);
    await save('asha', body, id, 1);
    assert.equal((await detail('asha', id)).payers[0].account_name, 'Savings');
  });

  test('removing an account keeps its name on past expenses, even after an edit', async () => {
    const card = await addAccount('ben', 'Old card');
    const body = expense([['9.00', ['ben']]], 'ben', { account: card });
    const { id } = await save('ben', body);
    await t.as(users.ben, `delete from public.payment_accounts where id = $1`, [card]);
    body.payers = (await detail('ben', id)).payers;
    assert.deepEqual([body.payers[0].account, body.payers[0].account_name], [null, 'Old card']);
    await save('ben', body, id, 1);
    assert.equal((await detail('ben', id)).payers[0].account_name, 'Old card');
  });

  test('names that look like account numbers are refused', async () => {
    await assert.rejects(addAccount('ben', '4111 1111 1111 1111'), /account_name_not_a_number/);
    await addAccount('ben', 'Visa 4242');
  });

  test("nobody can change somebody else's account", async () => {
    const card = await addAccount('ben', 'Ben card');
    assert.equal((await t.as(users.asha, `update public.payment_accounts set name = 'x' where id = $1`, [card])).affected, 0);
    assert.equal((await t.as(users.asha, `delete from public.payment_accounts where id = $1`, [card])).affected, 0);
  });
});

describe('settling up', () => {
  test('a repayment clears the debt exactly', async () => {
    await save('asha', expense([['10.00', ['asha', 'ben', 'cara']]], 'asha'));
    await settle('ben', 'ben', 'asha', '3.33');
    await settle('asha', 'cara', 'asha', '3.33');
    assert.deepEqual(Object.values(await balances()).map(Number), [0, 0, 0]);
  });

  test('retrying records it once; it can be removed by its author or an admin', async () => {
    const id = randomUUID();
    await settle('ben', 'ben', 'cara', '5.00', id);
    await settle('ben', 'ben', 'cara', '5.00', id);
    assert.equal((await call('cara', 'public.household_settlements($1)', [home])).length, 1);
    await assert.rejects(call('cara', 'public.delete_settlement($1)', [id]), /not_your_payment/);
    await call('asha', 'public.delete_settlement($1)', [id]);
    assert.equal((await call('cara', 'public.household_settlements($1)', [home])).length, 0);
  });

  test('members record only their own payments; zero and self-payments are refused', async () => {
    await assert.rejects(settle('cara', 'ben', 'asha', '1.00'), /not_your_payment/);
    await assert.rejects(settle('ben', 'ben', 'asha', '0'), /check constraint/);
    await assert.rejects(settle('ben', 'ben', 'ben', '1.00'), /unknown_person/);
  });
});

describe('when things change around old expenses', () => {
  test('the currency locks once there is an expense', async () => {
    const change = `update public.households set currency = 'USD' where id = $1`;
    assert.equal((await money('asha')).currencyLocked, false);
    const { id } = await save('asha', expense([['9.00', ['asha']]], 'asha'));
    assert.equal((await money('asha')).currencyLocked, true);
    await assert.rejects(t.as(users.asha, change, [home]), /currency_locked/);
    await call('asha', 'public.delete_expense($1)', [id]);
    await t.as(users.asha, change, [home]);
  });

  test('someone who left still owes, can stay on old bills, but not join new ones', async () => {
    const body = expense([['9.00', ['asha', 'ben', 'cara']]], 'asha');
    const { id } = await save('asha', body);
    await t.as(users.ben, `select public.leave_household($1)`, [home]);
    assert.equal((await balances()).ben, '-3.00');
    assert.equal((await money('asha')).people.find((p: any) => p.name === 'ben').active, false);
    await save('asha', body, id, 1);
    await assert.rejects(save('asha', body), /unknown_person/);
    await settle('asha', 'ben', 'asha', '3.00');
    assert.equal(Number((await balances()).ben), 0);
  });

  test('someone who comes back is the same person in the books', async () => {
    await save('asha', expense([['9.00', ['asha', 'ben', 'cara']]], 'asha'));
    await t.as(users.ben, `select public.leave_household($1)`, [home]);
    const code = (await t.as(users.asha, `select public.create_invite($1) as code`, [home])).rows[0].code;
    await t.as(users.ben, `select public.join_household($1)`, [code]);
    assert.equal((await balances('ben')).ben, '-3.00');
  });

  test('deleting an account keeps the books intact', async () => {
    await save('ben', expense([['9.00', ['asha', 'ben', 'cara']]], 'ben'));
    await t.db.query(`delete from auth.users where id = $1`, [users.ben]);
    assert.deepEqual(await balances(), { asha: '-3.00', ben: '6.00', cara: '-3.00' });
  });

  test('renaming yourself updates the books', async () => {
    await t.as(users.ben, `update public.profiles set display_name = 'Benny' where id = $1`, [users.ben]);
    assert.ok('Benny' in (await balances()));
  });

  test('deleting the household removes everything', async () => {
    await save('ben', expense([['9.00', ['asha', 'ben', 'cara']]], 'ben'));
    await settle('ben', 'ben', 'asha', '1.00');
    await t.as(users.asha, `delete from public.households where id = $1`, [home]);
    for (const table of ['expenses', 'settlements', 'household_people']) {
      assert.equal((await t.db.query(`select 1 from public.${table} where household_id = $1`, [home])).rows.length, 0, table);
    }
  });
});

describe('bill files', () => {
  const upload = (user: string, path: string) =>
    t.as(users[user], `insert into storage.objects (bucket_id, name, owner_id) values ('bills', $1, $2)`, [path, users[user]]);
  const canRead = async (user: string, path: string) =>
    (await t.as(users[user], `select 1 from storage.objects where name = $1`, [path])).rows.length === 1;

  test('only people who can edit the expense add files; only the household sees them', async () => {
    const { id } = await save('ben', expense([['9.00', ['asha', 'ben']]], 'ben'));
    const path = `${home}/${id}/${randomUUID()}.jpg`;
    await assert.rejects(upload('cara', path), /row-level security/);
    await assert.rejects(upload('dan', path), /row-level security/);
    await upload('ben', path);
    await call('ben', 'public.add_attachment($1, $2)', [id, path]);
    assert.deepEqual((await detail('cara', id)).files, [path]);
    assert.equal(await canRead('cara', path), true);
    assert.equal(await canRead('dan', path), false);
    await assert.rejects(call('cara', 'public.remove_attachment($1)', [path]), /not_your_expense/);
  });

  test('files cannot be filed under another household or an odd path', async () => {
    const { id } = await save('ben', expense([['9.00', ['ben']]], 'ben'));
    for (const path of [`${randomUUID()}/${id}/${randomUUID()}.jpg`, `${home}/${id}/evil.html`, `${home}/../x.jpg`]) {
      await assert.rejects(upload('ben', path), /row-level security/, path);
      await assert.rejects(call('ben', 'public.add_attachment($1, $2)', [id, path]), /not_your_expense/, path);
    }
  });

  test('deleting an expense returns its files, which can then be removed', async () => {
    const { id } = await save('ben', expense([['9.00', ['ben']]], 'ben'));
    const path = `${home}/${id}/${randomUUID()}.pdf`;
    await upload('ben', path);
    await call('ben', 'public.add_attachment($1, $2)', [id, path]);
    assert.deepEqual(await call('ben', 'public.delete_expense($1)', [id]), [path]);
    assert.equal((await t.as(users.cara, `delete from storage.objects where name = $1`, [path])).affected, 0);
    assert.equal((await t.as(users.ben, `delete from storage.objects where name = $1`, [path])).affected, 1);
  });
});
