import { billLinks, removeBillFiles } from '@/lib/bills';
import { unwrap } from '@/lib/households';
import type { Decimal } from '@/lib/money';
import type { Month } from '@/lib/report';
import { supabase } from '@/lib/supabase';

/** What only you can see: your own expenses, categories and budgets. */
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
export type OwnExpense = OwnExpenseInput & { id: string; files: string[] };
/** `category` is null for the budget that covers everything, `amount` is null for no budget. */
export type BudgetChange = { category: string | null; amount: Decimal | null };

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

export const listOwnCategories = () => unwrap<OwnCategory[]>(supabase.rpc('my_categories'));

export const addOwnCategory = (name: string) =>
  unwrap<{ id: string }>(supabase.from('personal_categories').insert({ name }).select('id').single());

export const renameOwnCategory = (id: string, name: string) =>
  unwrap<null>(supabase.from('personal_categories').update({ name }).eq('id', id));

export const removeOwnCategory = (id: string) =>
  unwrap<null>(supabase.from('personal_categories').delete().eq('id', id));
