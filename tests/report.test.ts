import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addMonths } from '../src/lib/dates.ts';
import { currenciesOf, lastMonths, reportFor, ticksFor, type Entry, type Month } from '../src/lib/report.ts';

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
