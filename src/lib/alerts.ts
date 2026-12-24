/**
 * When to tell somebody: 'off', 'now', '+90' (that many minutes later) or '09:00' (the next time
 * the household's clock says so). The database checks for the same forms.
 */
export type Alert = string;
export type AlertKind = 'now' | 'later' | 'time' | 'off';

/** Half-typed text counts as a time, so that it can be corrected. */
export function kindOf(alert: Alert): AlertKind {
  if (alert === 'now' || alert === 'off') return alert;
  return alert.startsWith('+') ? 'later' : 'time';
}

/** In minutes. */
export const delays = [30, 60, 120, 240, 480, 720];
export const times = ['07:00', '09:00', '12:00', '18:00'];

export const minutesOf = (alert: Alert) => Number(alert.slice(1));

export function showDelay(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const say = (n: number, word: string) => (n === 0 ? '' : `${n} ${word}${n === 1 ? '' : 's'}`);
  return [say(hours, 'hour'), say(rest, 'minute')].filter(Boolean).join(' ');
}

/** What was typed, as '09:00', or null when it is not a time: "9", "9.30" and "9:30 pm" are. */
export function readTime(typed: string): string | null {
  const [, h, m = '00', half] = /^(\d{1,2})(?:[:.](\d{2}))?\s*([ap]m)?$/i.exec(typed.trim()) ?? [];
  if (h === undefined) return null;
  let hour = Number(h);
  if (half) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (half.toLowerCase() === 'pm' ? 12 : 0);
  }
  if (hour > 23 || Number(m) > 59) return null;
  return `${String(hour).padStart(2, '0')}:${m}`;
}

/** Ready to save, or null while a time is not finished. */
export const readAlert = (alert: Alert) => (kindOf(alert) === 'time' ? readTime(alert) : alert);

export function showAlert(alert: Alert): string {
  switch (kindOf(alert)) {
    case 'now':
      return 'Straight away';
    case 'later':
      return `${showDelay(minutesOf(alert))} later`;
    case 'time':
      return `At ${alert}`;
    case 'off':
      return 'Never';
  }
}

/** "America/New_York" is "New York" to the people who live there. */
export const cityOf = (timezone: string) => timezone.split('/').pop()!.replaceAll('_', ' ');
