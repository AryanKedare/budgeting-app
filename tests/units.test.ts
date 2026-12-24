import assert from 'node:assert/strict';
import { test } from 'node:test';

import { comparePriced, parseQuantity, perUnit, readPrintedQuantity, showPerUnit, showQuantity } from '../src/lib/units.ts';

test('grams and millilitres become exact parts of a kilo or litre', () => {
  assert.equal(parseQuantity('500', 'g'), '0.5');
  assert.equal(parseQuantity('1', 'ml'), '0.001');
  assert.equal(parseQuantity('0,5', 'g'), '0.0005');
  assert.equal(parseQuantity('1.50', 'kg'), '1.5');
  assert.equal(parseQuantity('10', 'piece'), '10');
});

test('nothing, and anything unclear, is refused', () => {
  for (const typed of ['', '0', '0.00', '1,234', '-1', 'two', '1234567890']) assert.equal(parseQuantity(typed, 'kg'), null, typed);
});

test('amounts read naturally', () => {
  assert.equal(showQuantity('0.5', 'kg'), '500 g');
  assert.equal(showQuantity('0.0005', 'kg'), '0.5 g');
  assert.equal(showQuantity('1.500', 'l'), '1.5 L');
  assert.equal(showQuantity('10', 'kg'), '10 kg');
  assert.equal(showQuantity('0', 'kg'), '0 kg');
  assert.equal(showQuantity('1', 'piece'), '1 piece');
  assert.equal(showQuantity('12', 'piece'), '12 pieces');
});

test('a price per kilo is exact when it ends, and marked when it does not', () => {
  assert.deepEqual(perUnit({ price: '11.25', quantity: '5' }, 'EUR'), { amount: '2.25', exact: true });
  assert.equal(showPerUnit({ price: '11.25', quantity: '5' }, 'kg', 'EUR'), '€2.25/kg');
  assert.equal(showPerUnit({ price: '1.99', quantity: '0.04' }, 'kg', 'EUR'), '€49.75/kg');
  assert.equal(showPerUnit({ price: '7.00', quantity: '3' }, 'kg', 'EUR'), '≈ €2.333/kg');
  assert.equal(showPerUnit({ price: '1.99', quantity: '10' }, 'piece', 'EUR'), '€0.199 each');
  assert.equal(showPerUnit({ price: '100', quantity: '3' }, 'l', 'JPY'), '≈ JPY 33.3/L');
});

test('stores are compared exactly, even when prices per kilo look the same', () => {
  assert.equal(comparePriced({ price: '2.50', quantity: '1' }, { price: '11.25', quantity: '5' }), 1);
  assert.equal(comparePriced({ price: '1.25', quantity: '0.5' }, { price: '2.50', quantity: '1' }), 0);
  assert.equal(comparePriced({ price: '7.00', quantity: '3' }, { price: '2.3333', quantity: '1' }), 1);
  assert.equal(comparePriced({ price: '0.1', quantity: '0.3' }, { price: '0.2', quantity: '0.6' }), 0);
});

test('amounts printed on a receipt are read only when they are clear', () => {
  assert.deepEqual(readPrintedQuantity('0.532 kg'), { amount: '0.532', unit: 'kg' });
  assert.deepEqual(readPrintedQuantity('0,532kg'), { amount: '0.532', unit: 'kg' });
  assert.deepEqual(readPrintedQuantity('2 x 500 g'), { amount: '1000', unit: 'g' });
  assert.deepEqual(readPrintedQuantity('6 x 0.33 L'), { amount: '1.98', unit: 'l' });
  assert.deepEqual(readPrintedQuantity('75 cl'), { amount: '750', unit: 'ml' });
  assert.deepEqual(readPrintedQuantity('3'), { amount: '3', unit: 'piece' });
  assert.deepEqual(readPrintedQuantity('10 Stk'), { amount: '10', unit: 'piece' });
  for (const text of ['', '0', 'about 2 kg', '2 x', '1,532 kg', '2 lb']) assert.equal(readPrintedQuantity(text), null, text);
});
