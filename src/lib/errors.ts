/** Plain-language versions of the error codes raised by the database functions. */
const messages: Record<string, string> = {
  not_signed_in: 'Please sign in again.',
  not_admin: 'Only a household admin can do that.',
  last_admin: 'This is the only admin. Make someone else an admin first, or delete the household.',
  invalid_invite: 'That invite code is wrong or has expired. Ask an admin for a new one.',
  invalid_timezone: 'That time zone was not recognised.',
  not_a_member: 'That person is no longer in this household.',
  not_allowed: 'You are not in this household.',
  currency_locked: 'The currency cannot change once expenses are recorded, because amounts are never converted.',
  not_your_expense: 'Only the person who added this expense, or an admin, can change it.',
  changed_elsewhere: 'Somebody else changed this expense while you were editing. Go back and open it again.',
  expense_gone: 'This expense has been deleted.',
  no_items: 'Add at least one item.',
  item_needs_people: 'Choose who shares every item.',
  discount_too_big: 'A discount cannot be more than the price.',
  payers_do_not_match: 'What people paid must add up to the total.',
  shares_do_not_match: 'The split does not add up to the total. Please try again.',
  unknown_person: 'Somebody on this bill is no longer in the household.',
  wrong_account: 'That account does not belong to the person who paid.',
  not_your_payment: 'You can only record payments you made or received, unless you are an admin.',
};

export function errorMessage(error: unknown): string {
  const message = (error as { message?: unknown } | null)?.message;
  if (typeof message !== 'string' || !message) return 'Something went wrong. Please try again.';
  if (/network request failed|failed to fetch|load failed/i.test(message)) {
    return 'Could not reach the server. Check your connection and try again.';
  }
  if (message.includes('account_name_not_a_number')) return 'Use a nickname, not the account or card number.';
  return messages[message] ?? message;
}
