import { unwrap } from '@/lib/households';
import type { Decimal } from '@/lib/money';
import type { Schedule } from '@/lib/schedule';
import { supabase } from '@/lib/supabase';

export type RecurringInput = Schedule & {
  title: string;
  category: string | null;
  /** Null when it is different every time, like electricity. */
  amount: Decimal | null;
  payer: string | null;
  account: string | null;
  /** Who shares it. Empty means everybody living there at the time. */
  people: string[];
  next_due: string;
};
export type RecurringBill = RecurringInput & {
  id: string;
  createdBy: string | null;
  last: { expense: string; total: Decimal; spent_on: string } | null;
};

export const listBills = (household: string) =>
  unwrap<RecurringBill[]>(supabase.rpc('household_bills', { target_household: household }));

export const saveBill = (household: string, id: string, bill: RecurringInput) =>
  unwrap<null>(supabase.rpc('save_recurring_bill', { target_household: household, bill_id: id, bill }));

/** `due` is the date on screen, so tapping twice cannot skip two bills. */
export const skipBill = (id: string, due: string) =>
  unwrap<null>(supabase.rpc('skip_recurring_bill', { target_bill: id, due }));

export const deleteBill = (id: string) => unwrap<null>(supabase.rpc('delete_recurring_bill', { target_bill: id }));
