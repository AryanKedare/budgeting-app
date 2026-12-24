import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { compare, splitBill } from '../src/lib/money.ts';
import { toForm } from '../src/lib/scan.ts';
import { readBill, type RawBill } from '../supabase/functions/read-bill/read-bill.ts';

const raw = (change: Partial<RawBill> = {}): RawBill => ({
  is_bill: true,
  shop: 'Corner Shop',
  date: '2026-01-31',
  currency: 'EUR',
  items: [{ name: 'Rice 5 kg', quantity: '5 kg', price: '12.50', discount: '' }],
  bill_discount: '',
  tax: '',
  tip: '',
  total: '12.50',
  ...change,
});
const item = (price: string, discount = '', name = 'Item', quantity = '') => ({ name, quantity, price, discount });
const pricesOf = (...prices: string[]) => toForm(raw({ items: prices.map((p) => item(p)) })).items.map((i) => i.price);

describe('turning a scan into a form', () => {
  test('keeps every digit and adds up to the printed total', () => {
    const form = toForm(
      raw({ items: [item('2.250'), item('1.999', '0.10'), item('10.00')], bill_discount: '1.00', tax: '0.3', total: '13.449' }),
    );
    assert.deepEqual(form.items.map((i) => [i.price, i.discount]), [['2.250', ''], ['1.999', '0.10'], ['10.00', '']]);
    const split = splitBill(
      {
        items: form.items.map((i) => ({ price: i.price, discount: i.discount || '0', people: ['a', 'b'] })),
        billDiscount: form.billDiscount,
        tax: form.tax,
        tip: form.tip || '0',
      },
      'EUR',
    );
    assert.equal(compare(split.total, form.total!), 0);
  });

  test('currency signs and tax letters go, amounts stay', () => {
    assert.deepEqual(
      pricesOf('€ 3,50', 'Rs. 1234.00', '3.00 A', '4.20 €', '1 234.50', '.50', '₹99'),
      ['3,50', '1234.00', '3.00', '4.20', '1234.50', '.50', '99'],
    );
    assert.equal(toForm(raw({ total: '€1.237,50' })).total, '1237.50');
  });

  test('unclear amounts are left for the person to fix, never guessed', () => {
    assert.deepEqual(pricesOf('', '1,234', '2 x 1.50', '2 1.50', '12.S0', '??'), ['', '1,234', '', '', '', '']);
    assert.equal(toForm(raw({ total: '?' })).total, undefined);
  });

  test('discounts are positive however they were printed', () => {
    const form = toForm(raw({ items: [item('5.00', '-0.50'), item('4.00', '0.00')], bill_discount: '2.00-' }));
    assert.deepEqual(form.items.map((i) => i.discount), ['0.50', '']);
    assert.equal(form.billDiscount, '2.00');
  });

  test('returned deposits come off the whole bill', () => {
    const form = toForm(raw({ items: [item('5.00'), item('-0.25'), item('0.75-'), item('-€1.00')], bill_discount: '1.00' }));
    assert.equal(form.items.length, 1);
    assert.equal(form.billDiscount, '3.00');
  });

  test('how much was bought is kept only when it is clear', () => {
    const amounts = toForm(raw({ items: [item('3.00', '', 'Milk', '2 x 1 L'), item('1.06', '', 'Apples', '0.532 kg'), item('1', '', 'Bag', 'some')] }));
    assert.deepEqual(amounts.items.map((i) => i.amount), [{ amount: '2', unit: 'l' }, { amount: '0.532', unit: 'kg' }, undefined]);
  });

  test('impossible or future dates and odd currencies are ignored', () => {
    for (const date of ['', '2026-02-30', '31/01/2026', '2999-01-01']) assert.equal(toForm(raw({ date })).date, undefined, date);
    assert.equal(toForm(raw()).date, '2026-01-31');
    assert.equal(toForm(raw({ currency: '€' })).currency, undefined);
  });
});

describe('asking Groq to read a bill', () => {
  const body = { household: 'home', image: '/9j/abc' };
  const run = async (reply: () => Response | Promise<Response>, setup = {}, request: unknown = body) => {
    const sent: { url: string; init: RequestInit }[] = [];
    const result = await readBill(request, {
      apiKey: 'test-key',
      allow: async () => undefined,
      fetch: (async (url: string, init: RequestInit) => {
        sent.push({ url, init });
        return reply();
      }) as unknown as typeof fetch,
      ...setup,
    });
    return { result, sent };
  };
  const answer = (bill: RawBill, finish_reason = 'stop') => () =>
    Response.json({ choices: [{ finish_reason, message: { content: JSON.stringify(bill) } }] });

  test('sends the photo and returns the bill', async () => {
    const { result, sent } = await run(answer(raw()));
    assert.deepEqual(result, { bill: raw() });
    const request = JSON.parse(sent[0].init.body as string);
    assert.equal(request.messages[0].content[1].image_url.url, 'data:image/jpeg;base64,/9j/abc');
    assert.equal(request.response_format.json_schema.strict, true);
  });

  // What a supermarket receipt looks like: a discount on one item, some bought twice, one by weight.
  const shopping = raw({
    items: [
      item('2.10', '0.84', 'Orange juice'),
      item('1.19', '', 'Bread'),
      item('1.98', '', 'Biscuits 2 x 0.99', '2'),
      item('2.09', '', 'Ginger 0.418 kg x 5.00', '0.418 kg'),
      item('0.99', '', 'Onions'),
    ],
    total: '7.51',
  });
  const stuck = { ...shopping, items: Array.from({ length: 127 }, () => shopping.items[0]) };
  const wrong = { ...shopping, items: shopping.items.slice(1) };
  /** Gives each answer in turn. */
  const answers = (...replies: (() => Response)[]) => () => replies.shift()!();

  test('a bill that adds up is asked for once, and never with a temperature that repeats itself', async () => {
    const { result, sent } = await run(answer(shopping));
    assert.deepEqual(result, { bill: shopping });
    assert.equal(sent.length, 1);
    assert.ok(JSON.parse(sent[0].init.body as string).temperature >= 0.5);
  });

  test('one item over and over is read again, and never reaches the form', async () => {
    const again = await run(answers(answer(stuck), answer(shopping)));
    assert.deepEqual(again.result, { bill: shopping });
    assert.equal(again.sent.length, 2);
    assert.deepEqual((await run(answers(answer(stuck, 'length'), answer(shopping)))).result, { bill: shopping });
    assert.deepEqual((await run(answers(answer(stuck), answer(stuck)))).result, { error: 'scan_failed' });
    assert.deepEqual((await run(answers(answer(stuck), answer(wrong)))).result, { bill: wrong });
  });

  test('items that miss the total are read again, and the better answer wins', async (t) => {
    t.mock.method(console, 'error', () => {});
    assert.deepEqual((await run(answers(answer(wrong), answer(shopping)))).result, { bill: shopping });
    // Neither adds up, or the second try fails: the person sees the first, with the form's warning.
    const other = { ...shopping, items: shopping.items.slice(2) };
    assert.deepEqual((await run(answers(answer(wrong), answer(other)))).result, { bill: wrong });
    assert.deepEqual((await run(answers(answer(wrong), () => new Response('', { status: 429 })))).result, { bill: wrong });
  });

  const busy = (seconds?: number) => () => new Response('', { status: 429, headers: seconds === undefined ? {} : { 'retry-after': `${seconds}` } });

  test('waits as long as Groq asks, once, if that is not long', async (t) => {
    t.mock.method(console, 'error', () => {});
    const waited: number[] = [];
    const setup = { wait: async (seconds: number) => waited.push(seconds) };
    assert.deepEqual((await run(answers(busy(12), answer(shopping)), setup)).result, { bill: shopping });
    assert.deepEqual((await run(answers(answer(stuck), busy(30), answer(shopping)), setup)).result, { bill: shopping });
    assert.deepEqual(waited, [13, 31]);
    assert.deepEqual((await run(answers(busy(12), busy(12)), setup)).result, { error: 'scan_busy' });
    assert.equal(waited.length, 3);
  });

  test('does not wait for long, or when the first answer can be used', async (t) => {
    t.mock.method(console, 'error', () => {});
    const setup = { wait: async () => assert.fail('waited') };
    assert.deepEqual((await run(busy(60), setup)).result, { error: 'scan_busy' });
    assert.deepEqual((await run(busy(), setup)).result, { error: 'scan_busy' });
    assert.deepEqual((await run(busy(3000), setup)).result, { error: 'scan_used_up' });
    assert.deepEqual((await run(answers(answer(wrong), busy(12)), setup)).result, { bill: wrong });
  });

  test('tax and discounts that the prices already include are not counted again', async () => {
    // The VAT table and "TOTAL DISCOUNT 0.84" below the total, both read as if they came on top.
    const both = await run(answer({ ...shopping, tax: '4.95', bill_discount: '0.84' }));
    assert.deepEqual(both.result, { bill: shopping });
    assert.equal(both.sent.length, 1);
    assert.deepEqual((await run(answer({ ...shopping, tax: '0.93' }))).result, { bill: shopping });
    assert.deepEqual((await run(answer({ ...shopping, bill_discount: '0.84' }))).result, { bill: shopping });
    // Only the repeat goes: here the tip is real and the tax is not.
    const tipped = { ...shopping, tip: '1.00', total: '8.51' };
    assert.deepEqual((await run(answer({ ...tipped, tax: '0.93' }))).result, { bill: tipped });
  });

  test('tax and discounts that do come on top stay, and so does anything unclear', async () => {
    const onTop = { ...shopping, tax: '0.75', bill_discount: '1.00', total: '7.26' };
    assert.deepEqual((await run(answer(onTop))).result, { bill: onTop });
    const unclear = { ...wrong, tax: '4.95' };
    assert.deepEqual((await run(answer(unclear))).result, { bill: unclear });
  });

  test('the same thing bought many times is not mistaken for that', async () => {
    const crate = raw({ items: Array.from({ length: 24 }, () => item('0.99', '', 'Water')), total: '23.76' });
    const { result, sent } = await run(answer(crate));
    assert.deepEqual(result, { bill: crate });
    assert.equal(sent.length, 1);
  });

  test('without a readable total the items are taken as they are', async () => {
    const { result, sent } = await run(answer({ ...shopping, total: '' }));
    assert.deepEqual(result, { bill: { ...shopping, total: '' } });
    assert.equal(sent.length, 1);
  });

  test('does not tell Groq which household is asking', async () => {
    const household = '1ba8fabb-a65c-41b6-a87c-0c12e10aaca6';
    const { sent } = await run(answer(raw()), {}, { ...body, household });
    assert.ok(!JSON.stringify(sent).includes(household));
  });

  test('nothing is sent without a key, permission or a real photo', async () => {
    const cases: [object, unknown, string][] = [
      [{ apiKey: undefined }, body, 'scan_not_set_up'],
      [{ allow: async () => 'not_allowed' }, body, 'not_allowed'],
      [{ allow: async () => 'scan_limit' }, body, 'scan_limit'],
      [{}, null, 'scan_failed'],
      [{}, { household: 'home', image: 'iVBORw0KGgo' }, 'scan_failed'],
      [{}, { household: 'home', image: '/9j/'.padEnd(8_000_001, 'a') }, 'scan_too_big'],
    ];
    for (const [setup, request, error] of cases) {
      const { result, sent } = await run(answer(raw()), setup, request);
      assert.deepEqual(result, { error });
      assert.equal(sent.length, 0, error);
    }
  });

  test('problems become clear codes', async (t) => {
    t.mock.method(console, 'error', () => {});
    const cases: [() => Response | Promise<Response>, string][] = [
      [() => new Response('', { status: 429 }), 'scan_busy'],
      [() => new Response('', { status: 500 }), 'scan_failed'],
      [() => Promise.reject(new Error('offline')), 'scan_failed'],
      [() => Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'not json' } }] }), 'scan_failed'],
      [answer(raw(), 'length'), 'scan_too_long'],
      [answer(raw({ is_bill: false })), 'scan_no_items'],
      [answer(raw({ items: [] })), 'scan_no_items'],
    ];
    for (const [reply, error] of cases) assert.deepEqual((await run(reply)).result, { error });
  });
});
