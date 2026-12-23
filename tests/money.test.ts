import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { add, compare, formatMoney, parseAmount, splitBill, subtract, suggestRepayments } from '../src/lib/money.ts';

const bill = (items: [price: string, people: string[], discount?: string][], extra = {}) => ({
  items: items.map(([price, people, discount]) => ({ price, people, discount: discount ?? '0' })),
  billDiscount: '0',
  tax: '0',
  tip: '0',
  ...extra,
});
const shares = (split: ReturnType<typeof splitBill>) =>
  Object.fromEntries(split.shares.map((s) => [s.person, s.amount]));

describe('reading typed amounts', () => {
  const cases: [string, string | null][] = [
    ['2.25', '2.25'],
    ['2,25', '2.25'],
    ['1.999', '1.999'],
    ['0,125', '0.125'],
    ['1,234.50', '1234.50'],
    ['1.234,50', '1234.50'],
    ['1,23,456.70', '123456.70'],
    ['1,234,567', '1234567'],
    ['1 234.5', '1234.5'],
    ['.5', '0.5'],
    ['5.', '5'],
    ['007', '7'],
    // Could mean 1234 or 1.234, so ask rather than guess.
    ['1,234', null],
    ['', null],
    ['-5', null],
    ['abc', null],
    ['1.2.3', null],
    ['1e5', null],
    ['1234567890123', null],
  ];
  for (const [typed, expected] of cases) {
    test(`"${typed}" is ${expected ?? 'refused'}`, () => assert.equal(parseAmount(typed), expected));
  }
});

describe('exact arithmetic', () => {
  test('has none of the usual floating-point drift', () => {
    assert.equal(add('0.1', '0.2'), '0.3');
    assert.equal(subtract('1.00', '0.90'), '0.10');
    assert.equal(add(...Array<string>(1000).fill('0.01')), '10.00');
    assert.equal(add('999999999999.99', '0.01'), '1000000000000.00');
    assert.equal(compare('2.50', '2.5'), 0);
    assert.equal(compare('2.25', '2.5'), -1);
  });
});

describe('splitting a bill', () => {
  test('10.00 between three adds up to exactly 10.00, extra cent to the payer', () => {
    const split = splitBill(bill([['10.00', ['a', 'b', 'c']]]), 'EUR', ['b']);
    assert.deepEqual(shares(split), { a: '3.33', b: '3.34', c: '3.33' });
    assert.deepEqual(split.extra, ['b']);
  });

  test('an even split has no extra cent', () => {
    const split = splitBill(bill([['9.00', ['a', 'b', 'c']]]), 'EUR');
    assert.deepEqual(shares(split), { a: '3.00', b: '3.00', c: '3.00' });
    assert.deepEqual(split.extra, []);
  });

  test('items go only to the people who share them', () => {
    const split = splitBill(bill([['4.50', ['a']], ['3.00', ['a', 'b']]]), 'EUR');
    assert.deepEqual(shares(split), { a: '6.00', b: '1.50' });
  });

  test('an item discount helps only the people sharing that item', () => {
    const split = splitBill(bill([['10.00', ['a'], '4.00'], ['10.00', ['b']]]), 'EUR');
    assert.deepEqual(shares(split), { a: '6.00', b: '10.00' });
  });

  test('bill discount, tax and tip follow what each person had', () => {
    // a had 30, b had 10; 40 - 8 + 4 + 4 = 40.
    const split = splitBill(bill([['30', ['a']], ['10', ['b']]], { billDiscount: '8', tax: '4', tip: '4' }), 'EUR');
    assert.equal(split.subtotal, '40.00');
    assert.equal(split.total, '40.00');
    assert.deepEqual(shares(split), { a: '30.00', b: '10.00' });
  });

  test('a price typed with three decimals stays exact', () => {
    const split = splitBill(bill([['1.999', ['a', 'b']]]), 'EUR');
    assert.equal(split.total, '1.999');
    assert.equal(add(...split.shares.map((s) => s.amount)), '1.999');
  });

  test('currencies without cents split into whole units', () => {
    assert.deepEqual(shares(splitBill(bill([['100', ['a', 'b', 'c']]]), 'JPY')), { a: '34', b: '33', c: '33' });
  });

  test('a tip on an otherwise free bill is shared equally', () => {
    const split = splitBill(bill([['5.00', ['a', 'b'], '5.00']], { tip: '1.00' }), 'EUR');
    assert.deepEqual(shares(split), { a: '0.50', b: '0.50' });
  });

  test('impossible bills are refused', () => {
    assert.throws(() => splitBill(bill([]), 'EUR'), /no_items/);
    assert.throws(() => splitBill(bill([['5', []]]), 'EUR'), /item_needs_people/);
    assert.throws(() => splitBill(bill([['5', ['a'], '6']]), 'EUR'), /discount_too_big/);
    assert.throws(() => splitBill(bill([['5', ['a']]], { billDiscount: '6' }), 'EUR'), /discount_too_big/);
  });

  test('2,000 random bills: shares always total exactly, each within one cent of the true value', () => {
    let seed = 42;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const cents = (n: number) => `${Math.floor(n / 100)}.${String(n % 100).padStart(2, '0')}`;
    const people = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    for (let round = 0; round < 2000; round++) {
      const items = Array.from({ length: 1 + random(8) }, () => {
        const price = random(20000);
        const chosen = people.filter(() => random(2));
        return { price, discount: price ? random(price) : 0, people: chosen.length ? chosen : ['a'] };
      });
      const net = items.reduce((sum, i) => sum + i.price - i.discount, 0);
      const billDiscount = net ? random(net) : 0;
      const [tax, tip] = [random(3000), random(3000)];
      const split = splitBill(
        {
          items: items.map((i) => ({ price: cents(i.price), discount: cents(i.discount), people: i.people })),
          billDiscount: cents(billDiscount),
          tax: cents(tax),
          tip: cents(tip),
        },
        'EUR',
      );
      const total = net - billDiscount + tax + tip;
      assert.equal(split.total, cents(total));
      assert.equal(add(...split.shares.map((s) => s.amount)), cents(total));
      if (net === 0) continue;
      for (const share of split.shares) {
        const had = items.reduce(
          (sum, i) => sum + (i.people.includes(share.person) ? (i.price - i.discount) / i.people.length : 0),
          0,
        );
        assert.ok(Math.abs(Number(share.amount) * 100 - (had * total) / net) < 1.000001);
      }
    }
  });
});

describe('settling up', () => {
  test('suggests payments that clear every balance exactly', () => {
    const balances = [
      { person: 'a', amount: '66.67' },
      { person: 'b', amount: '-33.33' },
      { person: 'c', amount: '-33.34' },
    ];
    assert.deepEqual(suggestRepayments(balances), [
      { from: 'c', to: 'a', amount: '33.34' },
      { from: 'b', to: 'a', amount: '33.33' },
    ]);
  });

  test('needs at most one payment fewer than there are people', () => {
    const payments = suggestRepayments([
      { person: 'a', amount: '50' },
      { person: 'b', amount: '-20' },
      { person: 'c', amount: '10' },
      { person: 'd', amount: '-40' },
    ]);
    assert.ok(payments.length <= 3);
    assert.equal(add(...payments.map((p) => p.amount)), '60');
  });

  test('settled households need nothing', () => {
    assert.deepEqual(suggestRepayments([{ person: 'a', amount: '0.00' }]), []);
  });
});

describe('showing money', () => {
  const cases: [string, string, string][] = [
    ['2.5', 'EUR', '€2.50'],
    ['1234567.8', 'EUR', '€1,234,567.80'],
    ['1234567.8', 'INR', '₹12,34,567.80'],
    ['-5', 'GBP', '-£5.00'],
    ['1.999', 'EUR', '€1.999'],
    ['2.500', 'EUR', '€2.50'],
    ['1500', 'JPY', 'JPY 1,500'],
    ['3.5', 'KWD', 'KWD 3.500'],
  ];
  for (const [amount, currency, expected] of cases) {
    test(`${amount} ${currency} shows as ${expected}`, () => assert.equal(formatMoney(amount, currency), expected));
  }
});
