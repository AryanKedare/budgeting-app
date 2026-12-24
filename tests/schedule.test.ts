import assert from 'node:assert/strict';
import { test } from 'node:test';

import { showDate } from '../src/lib/dates.ts';
import { daysBetween, describeDue, describeSchedule, dueBy, dueDate } from '../src/lib/schedule.ts';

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

test('dates are counted from the first one, so the end of a month comes back', () => {
  const monthly = [0, 1, 2, 12, 13].map((n) => dueDate('2027-01-31', { every: 1, unit: 'month' }, n));
  assert.deepEqual(monthly, ['2027-01-31', '2027-02-28', '2027-03-31', '2028-01-31', '2028-02-29']);
  assert.equal(dueDate('2028-02-29', { every: 1, unit: 'year' }, 1), '2029-02-28');
  assert.equal(dueDate('2026-12-24', { every: 2, unit: 'week' }, 1), '2027-01-07');
  assert.equal(dueDate('2026-11-01', { every: 3, unit: 'month' }, 1), '2027-02-01');
});

test('counts the dates that have come, today included', () => {
  const monthly = { every: 1, unit: 'month' } as const;
  assert.equal(dueBy('2026-10-24', monthly, '2026-12-24'), 3);
  assert.equal(dueBy('2026-10-25', monthly, '2026-12-24'), 2);
  assert.equal(dueBy('2026-12-24', monthly, '2026-12-24'), 1);
  assert.equal(dueBy('2026-12-25', monthly, '2026-12-24'), 0);
});
