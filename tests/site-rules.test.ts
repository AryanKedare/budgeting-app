import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const { headers } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const policy: string = headers[0].headers.find((h: { key: string }) => h.key === 'Content-Security-Policy').value;
const allowed = (what: string) => policy.split('; ').find((rule) => rule.startsWith(`${what} `))!.split(' ').slice(1);

// These rules only apply on the live site, so nothing on a developer's computer shows that one is missing.
test('the live site may read a chosen photo from memory, show it and send it to Supabase', () => {
  for (const source of ["'self'", 'blob:', 'https://*.supabase.co']) {
    assert.ok(allowed('connect-src').includes(source), `connect-src ${source}`);
    assert.ok(allowed('img-src').includes(source), `img-src ${source}`);
  }
});

test('the live site still runs only its own code and cannot be framed', () => {
  assert.deepEqual(allowed('script-src'), ["'self'"]);
  assert.deepEqual(allowed('frame-ancestors'), ["'none'"]);
});
