import assert from 'node:assert/strict';
import { test } from 'node:test';

import { idleMinutes, idleTooLong, readEmailLink } from '../src/lib/idle.ts';

const now = Date.UTC(2026, 11, 24, 12);
const ago = (minutes: number) => String(now - minutes * 60_000);

test('a browser signs you out only after being left alone for the whole time', () => {
  assert.equal(idleTooLong(ago(0), now), false);
  assert.equal(idleTooLong(ago(idleMinutes), now), false);
  assert.equal(idleTooLong(ago(idleMinutes + 1), now), true);
});

test('when it is unclear how long ago it was used, it asks for the password', () => {
  assert.equal(idleTooLong(null, now), true);
  assert.equal(idleTooLong('', now), true);
  assert.equal(idleTooLong('soon', now), true);
  assert.equal(idleTooLong(ago(-120), now), true);
});

test('only a link for a new password signs somebody in', () => {
  assert.deepEqual(readEmailLink('#access_token=a&refresh_token=r&type=recovery'), { kind: 'recovery', access: 'a', refresh: 'r' });
  for (const type of ['signup', 'magiclink', 'invite', 'email_change', '']) {
    assert.deepEqual(readEmailLink(`#access_token=a&refresh_token=r&type=${type}`), { kind: 'confirmed', access: 'a' });
  }
});

test('expired links are recognised, and ordinary addresses left alone', () => {
  assert.deepEqual(readEmailLink('#error=access_denied&error_code=otp_expired&error_description=x'), { kind: 'expired' });
  assert.equal(readEmailLink(''), null);
  assert.equal(readEmailLink('#main'), null);
});
