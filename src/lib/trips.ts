import { daysBetween, showDate, todayIn } from './dates.ts';

/** A household for good, or a trip with a last day. */
export type Space = {
  kind: 'home' | 'trip';
  timezone: string;
  starts_on: string | null;
  ends_on: string | null;
};
export type Stage = 'ahead' | 'now' | 'over';

/** Null for a home, which has no end. The last day still counts, as in the database. */
export function stageOf(space: Space, now = new Date()): Stage | null {
  if (!space.starts_on || !space.ends_on) return null;
  const today = todayIn(space.timezone, now);
  return today > space.ends_on ? 'over' : today < space.starts_on ? 'ahead' : 'now';
}

/** Nothing can be added any more; people can still settle up. */
export const isOver = (space: Space, now = new Date()) => stageOf(space, now) === 'over';

const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

/** "Starts in 3 days", "5 days left", "Last day today", "Ended 19 Jan". */
export function showStage(space: Space, now = new Date()): string {
  const today = todayIn(space.timezone, now);
  switch (stageOf(space, now)) {
    case 'ahead': {
      const wait = daysBetween(today, space.starts_on!);
      return wait === 1 ? 'Starts tomorrow' : `Starts in ${days(wait)}`;
    }
    case 'now': {
      const left = daysBetween(today, space.ends_on!);
      return left === 0 ? 'Last day today' : `${days(left)} left`;
    }
    case 'over':
      return `Ended ${showDate(space.ends_on!, space.ends_on!.slice(0, 4) !== today.slice(0, 4))}`;
    case null:
      return '';
  }
}

/** Homes by name, trips that are on or coming by when they start, and past trips with the latest first. */
export function sortSpaces<T extends Space & { name: string }>(spaces: T[], now = new Date()) {
  const trips = spaces.filter((s) => s.kind === 'trip');
  return {
    homes: spaces.filter((s) => s.kind === 'home').sort((a, b) => a.name.localeCompare(b.name)),
    trips: trips.filter((s) => !isOver(s, now)).sort((a, b) => a.starts_on!.localeCompare(b.starts_on!) || a.name.localeCompare(b.name)),
    past: trips.filter((s) => isOver(s, now)).sort((a, b) => b.ends_on!.localeCompare(a.ends_on!) || a.name.localeCompare(b.name)),
  };
}
