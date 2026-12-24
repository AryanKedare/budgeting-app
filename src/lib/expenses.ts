import { unwrap } from '@/lib/households';
import type { Decimal } from '@/lib/money';
import { supabase } from '@/lib/supabase';
import type { Unit } from '@/lib/units';

/** Somebody in a household's books. `active` is false once they have left. */
export type Person = { id: string; userId: string | null; name: string; active: boolean; balance: Decimal };
export type Account = { id: string; ownerId: string; name: string };
export type OwnAccount = { id: string; name: string; shared: boolean };
export type Money = {
  people: Person[];
  accounts: Account[];
  currencyLocked: boolean;
  /** Everybody's ids in the order they joined, which gives each person their colour. */
  seats: string[];
};

export type Item = {
  name: string;
  price: Decimal;
  discount: Decimal;
  /** Who shares it. */
  people: string[];
  /** The grocery item it is, and how much of it was bought in that item's own unit. */
  product: string | null;
  quantity: Decimal | null;
  /** Who picked it up, which can be somebody other than who paid. */
  bought_by: string | null;
};
/** `new_product` starts keeping track of something for the first time. */
export type ItemInput = Item & { new_product?: { name: string; unit: Unit } };
export type Payer = { person: string; amount: Decimal; account: string | null; account_name: string | null };
export type Share = { person: string; amount: Decimal };

export type ExpenseInput = {
  title: string;
  category: string | null;
  store: string | null;
  /** Whether its items were added to the stock at home. */
  stocked: boolean;
  spent_on: string;
  note: string;
  bill_discount: Decimal;
  tax: Decimal;
  tip: Decimal;
  items: ItemInput[];
  payers: Payer[];
  shares: Share[];
};
/** Set when an expense pays a recurring bill, so that the bill moves on to its next date. */
export type PaysBill = { recurring: string; due: string };
export type ExpenseDetail = ExpenseInput & {
  id: string;
  version: number;
  total: Decimal;
  createdBy: string | null;
  files: string[];
};
export type ExpenseSummary = {
  id: string;
  title: string;
  category: string | null;
  spent_on: string;
  total: Decimal;
  payers: string[];
  shares: Record<string, Decimal>;
  files: number;
};
export type Settlement = {
  id: string;
  from: string;
  to: string;
  amount: Decimal;
  account_name: string | null;
  paid_on: string;
  createdBy: string | null;
};

export const pageSize = 50;

export const getMoney = (household: string) =>
  unwrap<Money>(supabase.rpc('household_money', { target_household: household }));

/** A group's id as the category includes everything inside that group. */
export const listExpenses = (household: string, category: string | null, skip = 0) =>
  unwrap<ExpenseSummary[]>(
    supabase.rpc('household_expenses', { target_household: household, skip, in_category: category }),
  );

export const getExpense = (id: string) =>
  unwrap<ExpenseDetail | null>(supabase.rpc('expense_detail', { target_expense: id }));

/** `version` is the one being edited, or null for a new expense. */
export const saveExpense = (
  household: string,
  id: string,
  expense: ExpenseInput & Partial<PaysBill>,
  version: number | null,
) =>
  unwrap<number>(
    supabase.rpc('save_expense', { target_household: household, expense_id: id, expense, expected_version: version }),
  );

export async function deleteExpense(id: string) {
  const files = await unwrap<string[]>(supabase.rpc('delete_expense', { target_expense: id }));
  // The expense is gone either way; a file left behind stays private to the household.
  if (files.length > 0) await supabase.storage.from('bills').remove(files);
}

// Settling up

export const listSettlements = (household: string) =>
  unwrap<Settlement[]>(supabase.rpc('household_settlements', { target_household: household }));

export const saveSettlement = (
  household: string,
  s: { id: string; from: string; to: string; amount: Decimal; paidOn: string; account: string | null },
) =>
  unwrap<null>(
    supabase.rpc('save_settlement', {
      target_household: household,
      settlement_id: s.id,
      payer: s.from,
      receiver: s.to,
      amount: s.amount,
      paid_on: s.paidOn,
      account: s.account,
    }),
  );

export const deleteSettlement = (id: string) =>
  unwrap<null>(supabase.rpc('delete_settlement', { target_settlement: id }));

// Payment accounts

export async function listOwnAccounts() {
  const { data } = await supabase.auth.getSession();
  return unwrap<OwnAccount[]>(
    supabase
      .from('payment_accounts')
      .select('id, name, shared')
      .eq('owner_id', data.session?.user.id ?? '')
      .order('name'),
  );
}

export const addAccount = (name: string, shared = true) =>
  unwrap<{ id: string }>(supabase.from('payment_accounts').insert({ name, shared }).select('id').single());

export const setAccountShared = (id: string, shared: boolean) =>
  unwrap<null>(supabase.from('payment_accounts').update({ shared }).eq('id', id));

export const removeAccount = (id: string) => unwrap<null>(supabase.from('payment_accounts').delete().eq('id', id));
