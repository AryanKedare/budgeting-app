import assert from 'node:assert/strict';
import { test } from 'node:test';

import { balanceIn, paymentsOf, positionsOf, type Books } from '../src/lib/overview.ts';

const books = (id: string, currency: string, balances: Record<string, string>, me: string | undefined = 'me'): Books => ({
  id,
  name: `The ${id}`,
  currency,
  me,
  people: Object.entries(balances).map(([person, balance]) => ({ id: person, name: person.toUpperCase(), balance })),
});

test('what you owe in one place and are owed in another is kept apart, and exact', () => {
  const all = [books('flat', 'EUR', { me: '-0.10', ben: '0.10' }), books('trip', 'EUR', { me: '0.30', cara: '-0.30' })];
  assert.deepEqual(positionsOf(all, 'EUR'), [{ currency: 'EUR', owed: '0.30', owe: '0.10', net: '0.20' }]);
});

test('currencies are never added together, and yours comes first', () => {
  const all = [
    books('delhi', 'INR', { me: '-500', ben: '500' }),
    books('flat', 'EUR', { me: '12.50', ben: '-12.50' }),
    books('oslo', 'NOK', { me: '0', ben: '0' }),
  ];
  assert.deepEqual(positionsOf(all, 'EUR').map((p) => [p.currency, p.net]), [['EUR', '12.50'], ['INR', '-500']]);
});

test('your own currency is there even when nothing is open', () => {
  assert.deepEqual(positionsOf([], 'EUR').map((p) => [p.currency, Number(p.net)]), [['EUR', 0]]);
});

test('payments are only yours, with what you have to pay first', () => {
  const all = [
    books('trip', 'EUR', { me: '20.00', cara: '-20.00' }),
    books('flat', 'EUR', { me: '-10.00', ben: '40.00', dan: '-30.00' }),
  ];
  assert.deepEqual(
    paymentsOf(all).map((p) => [p.pay, p.person, p.amount, p.householdName]),
    [[true, 'BEN', '10.00', 'The flat'], [false, 'CARA', '20.00', 'The trip']],
  );
});

test('somebody missing from the books has no balance', () => {
  const others = { ...books('flat', 'EUR', { ben: '5', cara: '-5' }), me: undefined };
  assert.equal(balanceIn(others), '0');
  assert.deepEqual(paymentsOf([others]), []);
});
