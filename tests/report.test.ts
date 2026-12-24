import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addMonths } from '../src/lib/dates.ts';
import { add, compare } from '../src/lib/money.ts';
import { currenciesOf, flowOf, lastMonths, percentOf, reportFor, ticksFor, type Entry, type Month, type Move } from '../src/lib/report.ts';

const entry = (changes: Partial<Entry>): Entry => ({
  id: Math.random().toString(),
  household: null,
  household_name: null,
  title: 'Something',
  spent_on: '2026-12-05',
  currency: 'EUR',
  category: null,
  category_name: null,
  icon: null,
  share: '0',
  paid: '0',
  account_name: null,
  files: 0,
  ...changes,
});
const own = (amount: string, changes: Partial<Entry> = {}) => entry({ share: amount, paid: amount, ...changes });
const shared = (share: string, paid: string, changes: Partial<Entry> = {}) =>
  entry({ household: 'h1', household_name: 'Home', share, paid, ...changes });
const food = { category: 'c1', category_name: 'Groceries' };

const month: Month = {
  currency: 'EUR',
  entries: [
    own('0.10', { ...food, account_name: 'Cash' }),
    own('12.345', { category: 'c2', category_name: 'Fun', account_name: 'HDFC card' }),
    shared('0.20', '30.00', { ...food, account_name: 'HDFC card' }),
    shared('40.00', '0', { category_name: 'Pets' }),
    shared('1.00', '0', { category_name: ' pets' }),
    shared('0', '9.99'), // paid for other people only
    own('500', { currency: 'INR' }),
  ],
  repayments: [
    { id: 'r1', currency: 'EUR', amount: '5.05', made: true, account_name: null },
    { id: 'r2', currency: 'EUR', amount: '7.00', made: false, account_name: null },
  ],
  months: [
    { month: '2026-10-01', currency: 'EUR', personal: '3.00', household: '0' },
    { month: '2026-12-01', currency: 'EUR', personal: '12.445', household: '41.20' },
    { month: '2026-12-01', currency: 'INR', personal: '500', household: '0' },
  ],
  budgets: [
    { category: null, name: null, icon: null, currency: 'EUR', amount: '53' },
    { category: 'c1', name: 'Groceries', icon: null, currency: 'EUR', amount: '0.30' },
    { category: 'c1', name: 'Groceries', icon: null, currency: 'INR', amount: '900' },
  ],
};

test('adds up what you spent exactly, counting only your part of shared bills', () => {
  const report = reportFor(month, 'EUR');
  assert.deepEqual([report.personal, report.household, report.total], ['12.445', '41.20', '53.645']);
  assert.equal(report.entries.length, 6);
});

test('puts your own and household spending on the same thing together, largest first', () => {
  const { categories } = reportFor(month, 'EUR');
  assert.deepEqual(
    categories.map((c) => [c.name, c.personal, c.household, c.total]),
    [
      ['Pets', '0', '41.00', '41.00'],
      ['Fun', '12.345', '0', '12.345'],
      ['Groceries', '0.10', '0.20', '0.30'],
    ],
  );
});

test('measures budgets against both kinds of spending', () => {
  const { budgets } = reportFor(month, 'EUR');
  assert.deepEqual(
    budgets.map((b) => [b.name, b.spent, b.left]),
    [
      [null, '53.645', '-0.645'],
      ['Groceries', '0.30', '0.00'],
    ],
  );
});

test('shows cash paid apart from spending, per account', () => {
  const { paid } = reportFor(month, 'EUR');
  assert.equal(paid.total, '57.485');
  assert.equal(paid.received, '7.00');
  assert.deepEqual(paid.accounts, [
    { name: 'HDFC card', amount: '42.345' },
    { name: null, amount: '15.04' },
    { name: 'Cash', amount: '0.10' },
  ]);
});

test('never adds different currencies together', () => {
  assert.deepEqual(currenciesOf(month), ['EUR', 'INR']);
  const rupees = reportFor(month, 'INR');
  assert.deepEqual([rupees.total, rupees.paid.total, rupees.budgets.length], ['500', '500', 1]);
  assert.equal(reportFor({ ...month, entries: [] }, 'EUR').total, '0');
});

test('fills in months without spending', () => {
  assert.deepEqual(
    lastMonths(month, 'EUR', '2026-12-01', 4).map((m) => [m.month, m.total]),
    [
      ['2026-09-01', '0'],
      ['2026-10-01', '3.00'],
      ['2026-11-01', '0'],
      ['2026-12-01', '53.645'],
    ],
  );
});

test('counts months across years', () => {
  assert.equal(addMonths('2026-12-24', 1), '2027-01-01');
  assert.equal(addMonths('2026-01-31', -1), '2025-12-01');
  assert.equal(addMonths('2026-03-01', -11), '2025-04-01');
  assert.equal(addMonths('2026-07-15', 0), '2026-07-01');
});

test('chart scales use round numbers and leave no bar outside', () => {
  assert.deepEqual(ticksFor(1234), [0, 500, 1000, 1500]);
  assert.deepEqual(ticksFor(0.55), [0, 0.2, 0.4, 0.6]);
  assert.deepEqual(ticksFor(0), [0, 1]);
  for (const n of [0.01, 1, 3, 7.5, 99.99, 100, 301, 54321]) {
    const ticks = ticksFor(n);
    assert.ok(ticks.at(-1)! >= n && ticks.length >= 3 && ticks.length <= 5, `${n}: ${ticks}`);
  }
});

const move = (amount: string, part: string | null, changes: Partial<Move> = {}): Move => ({
  id: Math.random().toString(), part, title: 'Something', moved_on: '2026-12-01', currency: 'EUR', amount, account_name: null, automatic: false, ...changes,
});
const parts = ['Savings', 'Mortgage', 'Car'].map((name, i) => ({ id: `p${i}`, name, icon: null, removed: i === 2 }));
const withIncome: Month = {
  ...month,
  parts,
  moves: [move('100.005', null), move('20.10', null), move('9000', null, { currency: 'INR' }), move('30.00', 'p1', { account_name: 'HDFC card' }), move('5', 'p2')],
  plan: [{ part: null, currency: 'EUR', amount: '150' }, { part: 'p0', currency: 'EUR', amount: '40' }, { part: 'p1', currency: 'INR', amount: '1' }],
};

test('says where the income went, counting every amount once', () => {
  const flow = flowOf(withIncome, 'EUR');
  assert.deepEqual([flow.received, flow.spent, flow.aside, flow.left], ['120.105', '53.645', '35.00', '31.460']);
  assert.equal(flow.expected, '150');
  // Shown when something went there or was planned, and always in the same place, so with the same colour.
  assert.deepEqual(flow.parts.map((p) => [p.name, p.amount, p.planned, p.place]), [
    ['Savings', '0', '40', 0], ['Mortgage', '30.00', null, 1], ['Car', '5', null, 2],
  ]);
  assert.equal(flowOf({ ...withIncome, moves: [] }, 'EUR').left, '-53.645');
});

test('money put in a part leaves an account, and is not spending', () => {
  const [before, after] = [reportFor(month, 'EUR'), reportFor(withIncome, 'EUR')];
  assert.equal(after.total, before.total);
  assert.equal(compare(after.paid.total, add(before.paid.total, '35.00')), 0);
  assert.deepEqual(currenciesOf({ ...withIncome, entries: [], months: [], repayments: [] }), ['EUR', 'INR']);
});

test('works before the database knows about income', () => {
  const flow = flowOf(month, 'EUR');
  assert.deepEqual([flow.received, flow.expected, flow.parts, flow.moves], ['0', null, [], []]);
});

test('percentages say when they are not exact', () => {
  assert.equal(percentOf('250', '1000.00'), '25%');
  assert.equal(percentOf('1', '3'), '≈33%');
  assert.equal(percentOf('2', '3'), '≈67%');
  assert.equal(percentOf('0.01', '3000'), 'under 1%');
  assert.equal(percentOf('0', '3000'), '0%');
  assert.equal(percentOf('3', '2'), '150%');
  assert.equal(percentOf('3', '0'), null);
});
