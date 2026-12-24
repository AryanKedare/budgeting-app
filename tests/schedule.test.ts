import assert from 'node:assert/strict';
import { test } from 'node:test';

import { showDate } from '../src/lib/dates.ts';
import { daysBetween, describeDue, describeSchedule } from '../src/lib/schedule.ts';

test('says when a bill is due in plain words', () => {
  const on = (due: string) => describeDue(due, '2026-12-24');
  assert.equal(on('2026-12-01'), '23 days overdue');
  assert.equal(on('2026-12-23'), '1 day overdue');
  assert.equal(on('2026-12-24'), 'Due today');
  assert.equal(on('2026-12-25'), 'Due tomorrow');
  assert.equal(on('2027-01-07'), 'Due in 14 days');
  assert.equal(on('2027-01-08'), `Due ${showDate('2027-01-08')}`);
});

test('counts days across clock changes, leap days and years', () => {
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2);
  assert.equal(daysBetween('2026-10-24', '2026-10-26'), 2);
  assert.equal(daysBetween('2028-02-28', '2028-03-01'), 2);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
});

test('says how often a bill comes', () => {
  assert.equal(describeSchedule({ every: 1, unit: 'month' }), 'Every month');
  assert.equal(describeSchedule({ every: 3, unit: 'month' }), 'Every 3 months');
});
