import { addDays, addMonths, showDate } from './dates.ts';

export type Unit = 'week' | 'month' | 'year';
export type Schedule = { every: number; unit: Unit };

export const schedules: Schedule[] = [
  { every: 1, unit: 'week' },
  { every: 2, unit: 'week' },
  { every: 1, unit: 'month' },
  { every: 2, unit: 'month' },
  { every: 3, unit: 'month' },
  { every: 6, unit: 'month' },
  { every: 1, unit: 'year' },
];

export const describeSchedule = ({ every, unit }: Schedule) =>
  every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`;

/** Whole days from one "YYYY-MM-DD" to another. Counted in UTC, so clock changes cannot lose a day. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The date after `times` more turns, always counted from the first: 31 Jan, 28 Feb, 31 Mar. The database does the same. */
export function dueDate(first: string, { every, unit }: Schedule, times: number): string {
  const day = Number(first.slice(8));
  if (unit === 'week') return addDays(first, 7 * every * times);
  const target = addMonths(first, times * every * (unit === 'year' ? 12 : 1));
  return `${target.slice(0, 8)}${String(Math.min(day, daysBetween(target, addMonths(target, 1)))).padStart(2, '0')}`;
}

/** How many of its dates have come by `today`, today included. */
export function dueBy(first: string, schedule: Schedule, today: string): number {
  let times = 0;
  while (dueDate(first, schedule, times) <= today) times += 1;
  return times;
}

export function describeDue(due: string, today: string): string {
  const days = daysBetween(today, due);
  if (days < -1) return `${-days} days overdue`;
  if (days === -1) return '1 day overdue';
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days <= 14) return `Due in ${days} days`;
  return `Due ${showDate(due)}`;
}
