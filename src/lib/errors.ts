/** Plain-language versions of the error codes raised by the database functions. */
const messages: Record<string, string> = {
  not_signed_in: 'Please sign in again.',
  not_admin: 'Only a household admin can do that.',
  last_admin: 'This is the only admin. Make someone else an admin first, or delete the household.',
  invalid_invite: 'That invite code is wrong or has expired. Ask an admin for a new one.',
  invalid_timezone: 'That time zone was not recognised.',
  not_a_member: 'That person is no longer in this household.',
};

export function errorMessage(error: unknown): string {
  const message = (error as { message?: unknown } | null)?.message;
  if (typeof message !== 'string' || !message) return 'Something went wrong. Please try again.';
  if (/network request failed|failed to fetch|load failed/i.test(message)) {
    return 'Could not reach the server. Check your connection and try again.';
  }
  return messages[message] ?? message;
}
