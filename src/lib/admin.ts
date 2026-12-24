import type { Session } from '@supabase/supabase-js';

import { unwrap } from '@/lib/households';
import { supabase } from '@/lib/supabase';

/**
 * For whoever runs the app, which is not the same as an admin of a household. This only decides what to show:
 * the database checks for itself, on every request.
 */
export const isAppAdmin = (session: Session | null) => session?.user.app_metadata?.app_admin === true;

export type AppOverview = {
  people: number;
  /** Have yet to open the link in their first email. */
  unconfirmed: number;
  /** Both over the last 30 days. */
  new: number;
  active: number;
  households: number;
  trips: number;
  files: number;
  file_bytes: number;
  database_bytes: number;
};
export type Person = {
  id: string;
  name: string;
  email: string | null;
  joined: string;
  confirmed: boolean;
  last_used: string | null;
  households: number;
  app_admin: boolean;
};
/** With how many households would go with them, and how many would get a new admin. */
export type PersonDetail = Person & { alone_in: number; hands_over: number };
export type AppInvitations = {
  emails: { email: string; invited_at: string }[];
  codes: { code: string; uses_left: number; expires_at: string }[];
  households: { id: string; name: string; expires_at: string }[];
};

export const getAppOverview = () => unwrap<AppOverview>(supabase.rpc('app_overview'));
/** The newest hundred that match. */
export const findPeople = (search: string) => unwrap<Person[]>(supabase.rpc('app_people', { search }));
export const getPerson = (person: string) => unwrap<PersonDetail>(supabase.rpc('app_person', { person }));

export const getInvitations = () => unwrap<AppInvitations>(supabase.rpc('app_invitations'));
export const inviteEmail = (address: string) => unwrap(supabase.rpc('app_invite_email', { address }));
export const uninviteEmail = (address: string) => unwrap(supabase.rpc('app_uninvite_email', { address }));
export const createAppCode = (people: number) => unwrap<string>(supabase.rpc('app_create_code', { people }));
export const cancelAppCode = (code: string) => unwrap(supabase.rpc('app_cancel_code', { old_code: code }));
export const cancelHouseholdCode = (household: string) =>
  unwrap(supabase.rpc('app_cancel_household_code', { target_household: household }));

/** Deletes somebody's account for good. The files that only they could reach have to go first. */
export async function deletePerson(person: string) {
  for (;;) {
    const files = await unwrap<{ bucket: string; path: string }[]>(supabase.rpc('app_delete_person', { person }));
    if (files.length === 0) return;
    let removed = 0;
    for (const bucket of new Set(files.map((f) => f.bucket))) {
      const paths = files.filter((f) => f.bucket === bucket).map((f) => f.path);
      removed += (await unwrap<unknown[]>(supabase.storage.from(bucket).remove(paths))).length;
    }
    if (removed === 0) throw new Error('their_files_left');
  }
}

/** What Supabase's free plan includes. */
export const freePlan = { database: 500_000_000, files: 1_000_000_000 };

/** "12.4 MB". */
export function showBytes(bytes: number): string {
  if (bytes < 100_000) return `${Math.ceil(bytes / 1000)} KB`;
  return bytes < 1_000_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${(bytes / 1_000_000_000).toFixed(2)} GB`;
}
