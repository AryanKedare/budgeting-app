import type { Alert } from '@/lib/alerts';
import { supabase } from '@/lib/supabase';
import type { Space } from '@/lib/trips';

export type Role = 'admin' | 'member';
/** A home, or a trip: a household with a last day. */
export type Household = Space & { id: string; name: string; currency: string };
export type HouseholdWithRole = Household & { role: Role };
export type Member = { userId: string; name: string; role: Role };
export type Invite = { code: string; expiresAt: string };
export type Profile = { id: string; display_name: string; currency: string };

/** When to hear about the grocery list, and about bills that are due. */
export type Alerts = { list_alert: Alert; bill_alert: Alert };
/** Null follows the household. */
export type OwnAlerts = { [K in keyof Alerts]: Alert | null };

type Result = PromiseLike<{ data: unknown; error: { message: string } | null }>;

export async function unwrap<T>(request: Result): Promise<T> {
  const { data, error } = await request;
  if (error) throw error;
  return data as T;
}

/** Access rules hide rows instead of failing, so "nothing changed" means "not allowed". */
async function requireChange(request: Result) {
  const rows = await unwrap<unknown[]>(request);
  if (rows.length === 0) throw new Error('not_admin');
}

async function currentUserId() {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('not_signed_in');
  return data.session.user.id;
}

// Profile

export async function getProfile() {
  const id = await currentUserId();
  return unwrap<Profile>(supabase.from('profiles').select('id, display_name, currency').eq('id', id).single());
}

export async function updateProfile(changes: Pick<Profile, 'display_name' | 'currency'>) {
  const id = await currentUserId();
  await unwrap(supabase.from('profiles').update(changes).eq('id', id));
}

// Households

export async function listHouseholds(): Promise<HouseholdWithRole[]> {
  const id = await currentUserId();
  const rows = await unwrap<{ role: Role; household: Household }[]>(
    supabase
      .from('household_members')
      .select('role, household:households(id, name, currency, timezone, kind, starts_on, ends_on)')
      .eq('user_id', id),
  );
  return rows.map((r) => ({ ...r.household, role: r.role })).sort((a, b) => a.name.localeCompare(b.name));
}

export async function listMembers(householdId: string): Promise<Member[]> {
  const rows = await unwrap<{ user_id: string; role: Role; profile: { display_name: string } }[]>(
    supabase
      .from('household_members')
      .select('user_id, role, profile:profiles(display_name)')
      .eq('household_id', householdId)
      .order('joined_at'),
  );
  return rows.map((r) => ({ userId: r.user_id, name: r.profile.display_name, role: r.role }));
}

export const createHousehold = (household: Pick<Household, 'name' | 'currency' | 'timezone'>) =>
  unwrap<string>(supabase.rpc('create_household', household));

export const createTrip = (trip: Pick<Household, 'name' | 'currency' | 'timezone'> & { starts_on: string; ends_on: string }) =>
  unwrap<string>(supabase.rpc('create_trip', trip));

export const joinHousehold = (code: string) =>
  unwrap<string>(supabase.rpc('join_household', { invite_code: code }));

export const leaveHousehold = (id: string) =>
  unwrap<null>(supabase.rpc('leave_household', { target_household: id }));

export async function getAlerts(household: string): Promise<{ own: OwnAlerts; everyone: Alerts }> {
  const { household: everyone, ...own } = await unwrap<OwnAlerts & { household: Alerts }>(
    supabase
      .from('household_members')
      .select('list_alert, bill_alert, household:households(list_alert, bill_alert)')
      .eq('household_id', household)
      .eq('user_id', await currentUserId())
      .single(),
  );
  return { own, everyone };
}

export const setOwnAlerts = (household: string, alerts: OwnAlerts) =>
  unwrap<null>(supabase.rpc('set_my_alerts', { target_household: household, ...alerts }));

// Admin only; the database enforces this.

export const updateHousehold = (id: string, changes: Partial<Pick<Household, 'name' | 'currency' | 'starts_on' | 'ends_on'> & Alerts>) =>
  requireChange(supabase.from('households').update(changes).eq('id', id).select('id'));

export async function deleteHousehold(id: string) {
  // Bill files are stored outside the database, and only a current admin may remove them.
  for (let from = 0; ; from += 1000) {
    const rows = await unwrap<{ path: string }[]>(
      supabase.from('expense_attachments').select('path').like('path', `${id}/%`).order('path').range(from, from + 999),
    );
    if (rows.length === 0) break;
    await unwrap(supabase.storage.from('bills').remove(rows.map((r) => r.path)));
  }
  await requireChange(supabase.from('households').delete().eq('id', id).select('id'));
}

export const setMemberRole = (id: string, userId: string, role: Role) =>
  unwrap<null>(supabase.rpc('set_member_role', { target_household: id, target_user: userId, new_role: role }));

export const removeMember = (id: string, userId: string) =>
  unwrap<null>(supabase.rpc('remove_member', { target_household: id, target_user: userId }));

export const createInvite = (id: string) =>
  unwrap<string>(supabase.rpc('create_invite', { target_household: id }));

export async function getInvite(id: string): Promise<Invite | null> {
  const row = await unwrap<{ code: string; expires_at: string } | null>(
    supabase
      .from('household_invites')
      .select('code, expires_at')
      .eq('household_id', id)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle(),
  );
  return row && { code: row.code, expiresAt: row.expires_at };
}
