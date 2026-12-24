import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addDays, daysBetween, showDates, todayIn } from '../src/lib/dates.ts';
import { isOver, showStage, sortSpaces, stageOf, type Space } from '../src/lib/trips.ts';

const trip = (starts_on: string, ends_on: string, timezone = 'UTC'): Space => ({ kind: 'trip', timezone, starts_on, ends_on });
const home: Space = { kind: 'home', timezone: 'UTC', starts_on: null, ends_on: null };
const at = (moment: string) => new Date(moment);

test('today depends on where you are', () => {
  const moment = at('2026-07-10T15:30:00Z');
  assert.equal(todayIn('UTC', moment), '2026-07-10');
  assert.equal(todayIn('Asia/Tokyo', moment), '2026-07-11');
  assert.equal(todayIn('Pacific/Honolulu', at('2026-01-01T05:00:00Z')), '2025-12-31');
});

test('days are counted by the calendar, across months, years and clock changes', () => {
  assert.equal(daysBetween('2026-12-30', '2027-01-02'), 3);
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2);
  assert.equal(daysBetween('2026-07-10', '2026-07-10'), 0);
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
});

test('a trip is ahead, on, or over, and its last day still counts', () => {
  const lisbon = trip('2026-07-01', '2026-07-10');
  assert.equal(stageOf(lisbon, at('2026-06-30T23:59:00Z')), 'ahead');
  assert.equal(stageOf(lisbon, at('2026-07-01T00:00:00Z')), 'now');
  assert.equal(stageOf(lisbon, at('2026-07-10T23:59:00Z')), 'now');
  assert.equal(stageOf(lisbon, at('2026-07-11T00:00:00Z')), 'over');
  assert.equal(isOver(trip('2026-07-01', '2026-07-10', 'Asia/Tokyo'), at('2026-07-10T15:00:00Z')), true);
});

test('a home has no end', () => {
  assert.equal(stageOf(home), null);
  assert.equal(isOver(home), false);
  assert.equal(showStage(home), '');
});

test('where it stands is said in words', () => {
  const lisbon = trip('2026-07-05', '2026-07-10');
  assert.equal(showStage(lisbon, at('2026-07-01T12:00:00Z')), 'Starts in 4 days');
  assert.equal(showStage(lisbon, at('2026-07-04T12:00:00Z')), 'Starts tomorrow');
  assert.equal(showStage(lisbon, at('2026-07-05T12:00:00Z')), '5 days left');
  assert.equal(showStage(lisbon, at('2026-07-09T12:00:00Z')), '1 day left');
  assert.equal(showStage(lisbon, at('2026-07-10T12:00:00Z')), 'Last day today');
  assert.match(showStage(lisbon, at('2026-07-12T12:00:00Z')), /^Ended (?!.*2026)/);
  assert.match(showStage(lisbon, at('2027-01-12T12:00:00Z')), /^Ended .*2026/);
});

test('dates of a trip name the year once when it is the same', () => {
  assert.equal(showDates('2026-07-01', '2026-07-10').match(/2026/g)?.length, 1);
  assert.match(showDates('2026-12-30', '2027-01-02'), /2026.*2027/);
  assert.doesNotMatch(showDates('2026-07-01', '2026-07-01'), /–/);
});

test('homes by name, trips by start, past trips with the latest first', () => {
  const named = (name: string, space: Space) => ({ ...space, name });
  const sorted = sortSpaces(
    [
      named('Oslo', trip('2026-09-01', '2026-09-05')),
      named('Rome', trip('2026-01-01', '2026-01-05')),
      named('Zoo Lane', home),
      named('Lisbon', trip('2026-07-01', '2026-07-10')),
      named('Bern', trip('2026-05-01', '2026-05-05')),
      named('Maple Street', home),
    ],
    at('2026-07-03T12:00:00Z'),
  );
  const names = (list: { name: string }[]) => list.map((s) => s.name);
  assert.deepEqual(names(sorted.homes), ['Maple Street', 'Zoo Lane']);
  assert.deepEqual(names(sorted.trips), ['Lisbon', 'Oslo']);
  assert.deepEqual(names(sorted.past), ['Bern', 'Rome']);
});
