import { billLinks, removeBillFiles } from '@/lib/bills';
import { localDate } from '@/lib/dates';
import { listOwnAccounts } from '@/lib/expenses';
import { getProfile, unwrap } from '@/lib/households';
import type { Decimal } from '@/lib/money';
import type { Month } from '@/lib/report';
import type { Schedule } from '@/lib/schedule';
import { supabase } from '@/lib/supabase';

/** What only you can see: your own expenses, income, plans, categories and budgets. */
export type OwnCategory = { id: string; name: string; icon: string | null };
export type OwnExpenseInput = {
  title: string;
  category: string | null;
  amount: Decimal;
  currency: string;
  spent_on: string;
  note: string;
  account: string | null;
  account_name: string | null;
};
/** `recurring` is the payment that added it by itself, while that still exists. */
export type OwnExpense = OwnExpenseInput & { id: string; files: string[]; recurring?: string | null };
/** `category` is null for the budget that covers everything, `amount` is null for no budget. */
export type BudgetChange = { category: string | null; amount: Decimal | null };

/** Money that came in, or that went to one of your parts when `part` is set. */
export type MoveInput = Omit<OwnExpenseInput, 'category' | 'spent_on'> & { part: string | null; moved_on: string };
export type OwnMove = MoveInput & { id: string; recurring: string | null };
/** Something that is added by itself each time it is due. */
export type OwnRecurringInput = Schedule &
  Pick<OwnExpenseInput, 'title' | 'category' | 'amount' | 'currency' | 'account'> & {
    kind: 'expense' | 'income' | 'part';
    part: string | null;
    next_due: string;
    timezone: string;
  };
export type OwnRecurring = Omit<OwnRecurringInput, 'timezone'> & { id: string };
/** `part` is null for what you expect to receive, `amount` is null for nothing planned. */
export type PlanChange = { part: string | null; amount: Decimal | null };

/** Everything behind the report for the month that `date` is in. */
export const getMonth = (date: string) => unwrap<Month>(supabase.rpc('my_month', { any_day: date }));

export async function getOwnExpense(id: string) {
  const expense = await unwrap<OwnExpense | null>(supabase.rpc('personal_expense', { target_expense: id }));
  return { expense, links: await billLinks('personal', expense?.files ?? []) };
}

export const saveOwnExpense = (id: string, expense: OwnExpenseInput, isNew: boolean) =>
  unwrap<null>(supabase.rpc('save_personal_expense', { expense_id: id, expense, is_new: isNew }));

export async function deleteOwnExpense(id: string) {
  const files = await unwrap<string[]>(supabase.rpc('delete_personal_expense', { target_expense: id }));
  await removeBillFiles('personal', files);
}

export const saveBudgets = (date: string, currency: string, budgets: BudgetChange[]) =>
  unwrap<null>(supabase.rpc('save_budgets', { any_day: date, budget_currency: currency, budgets }));

export const getMove = (id: string) => unwrap<OwnMove | null>(supabase.rpc('personal_move', { target_move: id }));

export const saveMove = (id: string, move: MoveInput, isNew: boolean) =>
  unwrap<null>(supabase.rpc('save_personal_move', { move_id: id, move, is_new: isNew }));

export const deleteMove = (id: string) => unwrap<null>(supabase.rpc('delete_personal_move', { move_id: id }));

export const listOwnRecurring = () => unwrap<OwnRecurring[]>(supabase.rpc('my_recurring'));

export const saveOwnRecurring = (id: string, item: OwnRecurringInput) =>
  unwrap<null>(supabase.rpc('save_personal_recurring', { item_id: id, item }));

export const deleteOwnRecurring = (id: string) =>
  unwrap<null>(supabase.rpc('delete_personal_recurring', { item_id: id }));

export const savePlan = (date: string, currency: string, plan: PlanChange[]) =>
  unwrap<null>(supabase.rpc('save_plan', { any_day: date, plan_currency: currency, plan }));

export const addPart = (name: string) => unwrap<string>(supabase.rpc('add_part', { part_name: name }));
export const renamePart = (id: string, name: string) =>
  unwrap<null>(supabase.from('personal_parts').update({ name }).eq('id', id));
export const removePart = (id: string) => unwrap<null>(supabase.rpc('remove_part', { target_part: id }));

/** What the form for your own money offers to choose from. */
export async function getChoices() {
  const [profile, categories, accounts, month] = await Promise.all([
    getProfile(),
    listOwnCategories(),
    listOwnAccounts(),
    getMonth(localDate()),
  ]);
  return { me: profile.id, currency: profile.currency, categories, accounts, parts: month.parts };
}

export const listOwnCategories = () => unwrap<OwnCategory[]>(supabase.rpc('my_categories'));

export const addOwnCategory = (name: string) =>
  unwrap<{ id: string }>(supabase.from('personal_categories').insert({ name }).select('id').single());

export const renameOwnCategory = (id: string, name: string) =>
  unwrap<null>(supabase.from('personal_categories').update({ name }).eq('id', id));

export const removeOwnCategory = (id: string) =>
  unwrap<null>(supabase.from('personal_categories').delete().eq('id', id));
