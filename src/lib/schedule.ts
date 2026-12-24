import { showDate } from './dates.ts';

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

export function describeDue(due: string, today: string): string {
  const days = daysBetween(today, due);
  if (days < -1) return `${-days} days overdue`;
  if (days === -1) return '1 day overdue';
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days <= 14) return `Due in ${days} days`;
  return `Due ${showDate(due)}`;
}
