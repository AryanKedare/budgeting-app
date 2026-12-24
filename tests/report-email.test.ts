import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { formatMoney } from '../src/lib/money.ts';
import { keepTrue } from '../supabase/functions/send-report/insights.ts';
import { change, minus, money, moneyFacts, monthBefore, type MoneyReport } from '../supabase/functions/send-report/numbers.ts';
import { Pdf, widthOf, wrap } from '../supabase/functions/send-report/pdf.ts';
import { sendReport } from '../supabase/functions/send-report/report.ts';

const home: MoneyReport = {
  name: 'Rose <b>Street</b>',
  currencies: [
    {
      currency: 'EUR', total: '1234.505', before: '1000', count: 3, received: null, aside: null,
      categories: [{ name: 'Groceries', amount: '1200.5', before: '1000' }, { name: 'Fun', amount: '34.005', before: '0' }],
      budgets: [],
      months: [{ month: '2026-11-01', amount: '1000' }, { month: '2026-12-01', amount: '1234.505' }],
      people: [{ name: 'Secret Asha', paid: '1234.505', share: '617.2525' }],
    },
  ],
};
type Sent = { url: string; body: any; key: string };

/** The function with everything outside it played by the test. */
function setup({ answer = { summary: 'You spent EUR 1,234.505.', points: ['Groceries came to EUR 1,200.50.'] } as unknown, ai = 200, mail = 200, report = home as unknown, refuse = '' } = {}) {
  const sent: Sent[] = [];
  const asked: [string, unknown][] = [];
  return {
    sent,
    asked,
    aiKey: 'ai-key',
    mailKey: 'mail-key',
    mailFrom: 'Household <overview@example.test>',
    today: '2026-12-24',
    wait: async () => {},
    ask: async (name: string, params: Record<string, unknown>) => {
      asked.push([name, params]);
      if (refuse && name === 'start_report') throw new Error(refuse);
      return name === 'start_report' ? { email: 'asha@example.test', name: 'Asha' } : report;
    },
    fetch: (async (url: string, init: RequestInit) => {
      sent.push({ url, body: JSON.parse(String(init.body)), key: (init.headers as Record<string, string>).authorization });
      if (url.includes('groq')) {
        return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] }, { status: ai, headers: { 'retry-after': '1' } });
      }
      return Response.json({ id: 'x' }, { status: mail });
    }) as unknown as typeof fetch,
  };
}
const ask = { about: 'household', household: 'h1', month: '2026-12-01' };
const pdfOf = (sent: Sent[]) => Buffer.from(sent.at(-1)!.body.attachments[0].content, 'base64').toString('latin1');
/** The words in a PDF, which are written in hexadecimal. */
const wordsIn = (pdf: string) => [...pdf.matchAll(/<([0-9a-f]*)> Tj/g)].map((m) => Buffer.from(m[1], 'hex').toString('latin1'));

describe('sending an overview', () => {
  test('emails a PDF to the address the database gives, whatever the request says', async () => {
    const s = setup();
    const result = await sendReport({ ...ask, to: 'thief@example.test', email: 'thief@example.test' }, s);
    assert.deepEqual(result, { sent_to: 'asha@example.test', insights: true });
    const [ai, mail] = s.sent;
    assert.deepEqual([ai.key, mail.key], ['Bearer ai-key', 'Bearer mail-key']);
    assert.deepEqual(mail.body.to, ['asha@example.test']);
    assert.equal(mail.body.attachments[0].filename, 'household-2026-12.pdf');
    const words = wordsIn(pdfOf(s.sent));
    for (const expected of ['EUR 1,234.505', 'EUR 34.005', 'Secret Asha', 'What stands out', 'December 2026, so far']) assert.ok(words.includes(expected), expected);
    assert.deepEqual(s.asked.map(([name]) => name), ['start_report', 'household_report']);
  });

  test('does not tell the AI who anybody is', async () => {
    const s = setup();
    await sendReport(ask, s);
    const prompt = JSON.stringify(s.sent[0].body);
    for (const secret of ['Asha', 'asha@', 'Rose']) assert.ok(!prompt.includes(secret), secret);
    assert.ok(prompt.includes('EUR 1,200.50'));
  });

  test('cannot be used to put code in the email', async () => {
    const s = setup({ answer: { summary: 'Fun <script>x</script> went up.', points: [] } });
    await sendReport(ask, s);
    const { html } = s.sent.at(-1)!.body;
    assert.doesNotMatch(html, /<script|<b>Street/);
  });

  test('still sends the numbers when the AI fails or makes things up', async () => {
    for (const s of [setup({ ai: 500 }), setup({ ai: 429 }), setup({ answer: 'nonsense' }), setup({ answer: { summary: 'You spent EUR 9,999.00.', points: [] } }), { ...setup(), aiKey: undefined }]) {
      assert.deepEqual(await sendReport(ask, s), { sent_to: 'asha@example.test', insights: false });
      assert.ok(!wordsIn(pdfOf(s.sent)).includes('What stands out'));
    }
  });

  test('says what is wrong', async () => {
    const error = async (body: unknown, s: Parameters<typeof sendReport>[1]) => ((await sendReport(body, s)) as { error: string }).error;
    assert.equal(await error(ask, { ...setup(), mailKey: undefined }), 'report_not_set_up');
    assert.equal(await error(ask, { ...setup(), mailFrom: undefined }), 'report_not_set_up');
    assert.equal(await error(ask, setup({ mail: 403 })), 'report_not_sent');
    assert.equal(await error(ask, setup({ refuse: 'report_limit' })), 'report_limit');
    assert.equal(await error(ask, setup({ refuse: 'relation "secret" does not exist' })), 'report_failed');
    assert.equal(await error(ask, setup({ report: { currencies: [] } })), 'report_empty');
    assert.equal(await error(ask, setup({ report: null })), 'report_empty');
    for (const bad of [null, {}, { ...ask, about: 'all' }, { ...ask, month: '2026-12-02' }, { ...ask, month: '2026-13-01' }]) assert.equal(await error(bad, setup()), 'report_failed');
  });

  test('sends nothing when the database refuses', async () => {
    const s = setup({ refuse: 'not_app_admin' });
    assert.deepEqual(await sendReport({ about: 'app', month: '2026-12-01' }, s), { error: 'not_app_admin' });
    assert.deepEqual(s.sent, []);
  });

  test('works for the app as a whole', async () => {
    const months = ['07', '08', '09', '10', '11', '12'].map((m, i) => ({ month: `2026-${m}-01`, joined: i, groups: 0, shared: 41 + i, own: 0 }));
    const s = setup({ report: { people: 14, unconfirmed: 2, active: 9, households: 4, trips: 2, files: 31, file_bytes: 18_400_000, database_bytes: 14_200_000, months } });
    assert.ok('sent_to' in (await sendReport({ about: 'app', month: '2026-12-01' }, s)));
    assert.ok(wordsIn(pdfOf(s.sent)).includes('14.2 MB'));
  });
});

describe('the AI’s sentences', () => {
  const facts = ['Spent: EUR 1,234.50 in 12 expenses.', 'Budget of EUR 300.00.'];
  test('are only kept if every number in them is real', () => {
    const { summary, points } = keepTrue(
      { summary: 'You spent EUR 1,234.50. That is 40% more. Not bad!', points: ['12 expenses.', 'About EUR 1,234.', 'EUR 1234.50', 'See www.example.com', '', 'All quiet.'] },
      facts,
    );
    assert.equal(summary, 'You spent EUR 1,234.50. Not bad!');
    assert.deepEqual(points, ['12 expenses.', 'EUR 1234.50', 'All quiet.']);
  });
});

describe('amounts', () => {
  test('are the same as in the app, with a code for the sign', () => {
    for (const [amount, currency] of [['1234.5', 'CHF'], ['0.205', 'CHF'], ['-1234567.1', 'CHF'], ['1000', 'KRW'], ['12', 'KWD']] as const) {
      const sign = formatMoney('0', currency).replace(/[\d.,]/g, '');
      assert.equal(money(amount, currency).replace(`${currency} `, ''), formatMoney(amount, currency).replace(sign, ''), `${amount} ${currency}`);
    }
    assert.equal(money('1234567.5', 'INR'), 'INR 12,34,567.50');
  });

  test('are subtracted exactly', () => {
    assert.equal(Number(minus('0.3', '0.1')), 0.2);
    assert.equal(minus('0.1', '0.3'), '-0.200000');
    assert.equal(change('10.10', '10.005', 'EUR', '2026-11-01'), 'EUR 0.095 more than in November 2026');
    assert.equal(change('5', '5.00', 'EUR', '2026-11-01'), 'the same as in November 2026');
    assert.equal(monthBefore('2026-01-01'), '2025-12-01');
  });

  test('of a month that is not over are called that', () => {
    assert.match(moneyFacts(home, '2026-12-01', true)[0], /not over yet/);
    assert.doesNotMatch(moneyFacts(home, '2026-12-01', false).join(), /not over yet/);
  });
});

describe('the PDF', () => {
  const file = (words: string) => {
    const pdf = new Pdf();
    pdf.addPage();
    pdf.text(48, 100, words);
    return Buffer.from(pdf.save('Test', (n, of) => `${n} of ${of}`)).toString('latin1');
  };

  test('has every part where its table of contents says', () => {
    const pdf = file('Hello');
    const table = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    assert.ok(pdf.slice(table).startsWith('xref'));
    const places = [...pdf.slice(table).matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
    assert.equal(places.length, 7);
    places.forEach((place, i) => assert.ok(pdf.slice(place).startsWith(`${i + 1} 0 obj\n`)));
    for (const [, length, content] of pdf.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) assert.equal(content.length, Number(length));
  });

  test('writes names from many languages without breaking', () => {
    const first = (words: string) => wordsIn(file(words))[0];
    assert.equal(first('Café (Zoë) \\ €5'), 'Café (Zoë) \\ \x805');
    assert.equal(first('Świąteczne Łódź'), 'Swiateczne Lódz');
    assert.equal(first('₹'), 'INR ');
    assert.match(first('किराना'), /^\?+$/);
  });

  test('wraps lines, and cuts words that are too long', () => {
    for (const words of ['one two three four five six seven', 'x'.repeat(300)]) {
      const lines = wrap(words, 100);
      assert.equal(lines.join('').replaceAll(' ', ''), words.replaceAll(' ', ''));
      for (const line of lines) assert.ok(widthOf(line) <= 100);
    }
    assert.deepEqual(wrap('  ', 100), []);
  });
});
