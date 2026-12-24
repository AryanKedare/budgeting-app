import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cityOf, delays, kindOf, readAlert, readTime, showAlert, times } from '../src/lib/alerts.ts';

test('times can be typed in the usual ways', () => {
  const typed = { '9': '09:00', '09:00': '09:00', ' 9.30 ': '09:30', '21:05': '21:05', '9 pm': '21:00', '12am': '00:00', '12:15 PM': '12:15' };
  for (const [text, time] of Object.entries(typed)) assert.equal(readTime(text), time, text);
});

test('anything else is not a time', () => {
  for (const text of ['', '24:00', '9:60', '9:5', 'nine', '13 pm', '0 am', '-9', '9:00:00']) assert.equal(readTime(text), null, text);
});

test('choices read naturally', () => {
  assert.equal(showAlert('now'), 'Straight away');
  assert.equal(showAlert('off'), 'Never');
  assert.equal(showAlert('09:00'), 'At 09:00');
  assert.equal(showAlert('+30'), '30 minutes later');
  assert.equal(showAlert('+60'), '1 hour later');
  assert.equal(showAlert('+121'), '2 hours 1 minute later');
  assert.equal(cityOf('America/Argentina/Buenos_Aires'), 'Buenos Aires');
});

test('everything offered is something the database accepts', () => {
  const accepted = /^(off|now|\+[1-9][0-9]{0,3}|([01][0-9]|2[0-3]):[0-5][0-9])$/;
  for (const choice of ['off', 'now', ...delays.map((d) => `+${d}`), ...times]) assert.match(readAlert(choice)!, accepted);
  assert.equal(kindOf('9:'), 'time');
  assert.equal(readAlert('9:'), null);
});
