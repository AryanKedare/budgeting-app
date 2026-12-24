/** Plain-language versions of the error codes raised by the database functions. */
const messages: Record<string, string> = {
  not_signed_in: 'Please sign in again.',
  wrong_password: 'That password is not right.',
  files_left: 'Some of your bills could not be removed, so your account is still here. Please try again.',
  not_admin: 'Only a household admin can do that.',
  not_app_admin: 'Only the app’s own admin can do that. If that is you, sign out and in again.',
  app_admin_stays: 'An app admin cannot be deleted here.',
  person_gone: 'This account has already been deleted.',
  their_files_left: 'Some of their bills could not be removed, so the account is still there. Please try again.',
  bad_email: 'That is not a full email address.',
  has_account: 'Somebody already has an account with that address.',
  last_admin: 'This is the only admin. Make someone else an admin first, or delete the household.',
  invalid_invite: 'That invite code is wrong or has expired. Ask an admin for a new one.',
  trip_over: 'This trip is over, so nothing can be added or changed. An admin can move its last day to open it again.',
  trip_already_over: 'The last day has already passed. Choose today or later.',
  invalid_timezone: 'That time zone was not recognised.',
  not_a_member: 'That person is no longer in this household.',
  not_allowed: 'You are not in this household.',
  currency_locked: 'The currency cannot change once expenses are recorded, because amounts are never converted.',
  not_your_expense: 'Only the person who added this expense, or an admin, can change it.',
  changed_elsewhere: 'Somebody else changed this expense while you were editing. Go back and open it again.',
  expense_gone: 'This expense has been deleted.',
  entry_gone: 'This has been deleted.',
  unknown_part: 'That part has been removed. Choose another one.',
  part_exists: 'You already have a part with that name.',
  starts_too_early: 'The first date is more than a year ago. Choose a later one.',
  no_items: 'Add at least one item.',
  item_needs_people: 'Choose who shares every item.',
  discount_too_big: 'A discount cannot be more than the price.',
  payers_do_not_match: 'What people paid must add up to the total.',
  shares_do_not_match: 'The split does not add up to the total. Please try again.',
  unknown_person: 'Somebody on this bill is no longer in the household.',
  wrong_account: 'That account does not belong to the person who paid.',
  unknown_category: 'That category has been removed. Choose another one.',
  category_exists: 'There is already a category with that name here.',
  not_your_bill: 'Only the person who added this bill, or an admin, can change it.',
  bill_gone: 'This bill has been deleted.',
  bill_already_recorded: 'Somebody has already recorded this bill. Go back to see the next one.',
  not_yours: 'Only the person who added this, or an admin, can change it.',
  store_exists: 'There is already a store with that name.',
  unknown_store: 'That store has been removed. Choose another one.',
  item_exists: 'There is already an item with that name.',
  unknown_item: 'One of these items has been removed. Go back and open this again.',
  unit_locked: 'The unit cannot change once amounts are recorded in it. Add a new item instead.',
  unit_mismatch: 'Somebody has just added an item with that name, counted differently. Go back and open this again.',
  on_the_list: 'That is already on the list.',
  list_item_gone: 'Somebody has already removed that from the list.',
  push_failed: 'This phone could not be set up for notifications. Check your connection and try again.',
  scan_not_set_up: 'Scanning is not set up yet. You can still type the items in.',
  scan_limit: 'You have scanned 40 bills in the last day. Type this one in, or try again tomorrow.',
  scan_busy: 'The bill reader is busy. Wait a minute and try again.',
  scan_used_up: 'The bill reader has reached its limit for now. Try again later, or type the items in.',
  scan_failed: 'The bill could not be read. Try again, or type the items in.',
  scan_too_big: 'That photo is too large to read. Try a smaller one.',
  scan_too_long: 'That bill is too long to read in one go. Photograph it in parts, or type the items in.',
  scan_no_items: 'No items were found. Try a sharper photo with the whole bill in view.',
  report_limit: 'You have asked for 10 overviews in the last day. Try again tomorrow.',
  report_empty: 'There is nothing in that month yet, so there is no overview to send.',
  report_not_set_up: 'Overviews by email are not set up yet.',
  report_not_sent: 'The overview is ready, but the email could not be sent. Try again later.',
  report_failed: 'The overview could not be made. Please try again.',
  report_unavailable: 'Overviews are not available right now. Check your connection and try again.',
  // From the Supabase library, when the function is missing or unreachable.
  'Edge Function returned a non-2xx status code': 'Scanning is not available right now. You can still type the items in.',
  'Failed to send a request to the Edge Function':
    'Could not reach the bill reader. Check your connection, or type the items in.',
  // From Supabase's login. The first is all it says when the database refuses an account.
  'Database error saving new user': 'No account was made. Household is by invitation, and that code is wrong or has expired. Ask for a new one.',
  'Invalid login credentials': 'That email or password is not right.',
  'Email not confirmed': 'Open the link in the email we sent you first, to confirm your address.',
  'email rate limit exceeded': 'Too many emails have been sent. Please try again in an hour.',
  not_your_payment: 'You can only record payments you made or received, unless you are an admin.',
};

export function errorMessage(error: unknown): string {
  const message = (error as { message?: unknown } | null)?.message;
  if (typeof message !== 'string' || !message) return 'Something went wrong. Please try again.';
  if (/network request failed|failed to fetch|load failed/i.test(message)) {
    return 'Could not reach the server. Check your connection and try again.';
  }
  if (message.includes('account_name_not_a_number')) return 'Use a nickname, not the account or card number.';
  if (message.includes('trip_dates')) return 'A trip cannot end before it starts.';
  if (message.includes('personal_categories_name_idx')) return messages.category_exists;
  if (message.includes('personal_parts_name_idx')) return messages.part_exists;
  return messages[message] ?? message;
}
