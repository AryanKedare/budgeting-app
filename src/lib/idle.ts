/** How long a browser may be left alone before it signs you out, unless you chose to stay signed in. */
export const idleMinutes = 30;

/** `lastActive` is what was stored: milliseconds as text, or null if nothing was. */
export function idleTooLong(lastActive: string | null, now: number) {
  const last = Number(lastActive);
  // Nothing stored, or a clock that was turned back: better to ask for the password.
  if (!lastActive || !Number.isFinite(last) || last > now + 60_000) return true;
  return now - last > idleMinutes * 60_000;
}

export type EmailLink =
  | { kind: 'recovery'; access: string; refresh: string }
  | { kind: 'confirmed'; access: string }
  | { kind: 'expired' };

/** What a link from an email brought along, in the part of the address after the #. */
export function readEmailLink(hash: string): EmailLink | null {
  const link = new URLSearchParams(hash.replace(/^#/, ''));
  if (link.has('error_code') || link.has('error')) return { kind: 'expired' };
  const access = link.get('access_token');
  const refresh = link.get('refresh_token');
  if (!access) return null;
  return link.get('type') === 'recovery' && refresh ? { kind: 'recovery', access, refresh } : { kind: 'confirmed', access };
}
