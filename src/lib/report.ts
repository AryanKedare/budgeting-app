import { addMonths } from './dates.ts';
import { add, compare, digitsAfterPoint, subtract, toUnits, type Decimal } from './money.ts';

/** Something you spent on: your own expense, or your part of a household's (then `household` is set). */
export type Entry = {
  id: string;
  household: string | null;
  household_name: string | null;
  title: string;
  spent_on: string;
  currency: string;
  /** One of your own categories, or null when the household's category has no match among them. */
  category: string | null;
  category_name: string | null;
  icon: string | null;
  /** What it cost you. */
  share: Decimal;
  /** What you handed over, which for a shared bill can be more, less or nothing. */
  paid: Decimal;
  account_name: string | null;
  files: number;
};
/** `made` is false when a housemate paid you back. */
export type Repayment = { id: string; currency: string; amount: Decimal; made: boolean; account_name: string | null };
export type MonthTotal = { month: string; currency: string; personal: Decimal; household: Decimal };
export type Budget = { category: string | null; name: string | null; icon: string | null; currency: string; amount: Decimal };
/** Somewhere your money goes that is not spending: savings, a mortgage, investments, or your own idea. */
export type Part = { id: string; name: string; icon: string | null; removed: boolean };
/** Income when `part` is null, or money you put in a part. `automatic` when it was added by itself. */
export type Move = {
  id: string;
  part: string | null;
  title: string;
  moved_on: string;
  currency: string;
  amount: Decimal;
  account_name: string | null;
  automatic: boolean;
};
/** What you expect each month: to receive when `part` is null, or to put in a part. */
export type Planned = { part: string | null; currency: string; amount: Decimal };
export type Month = {
  /** Your own currency. */
  currency: string;
  entries: Entry[];
  repayments: Repayment[];
  /** Up to twelve months, ending with this one. Months without spending are left out. */
  months: MonthTotal[];
  budgets: Budget[];
  /** Missing until the database has income and plans. */
  moves?: Move[];
  /** In the order they were added, removed ones included, so each keeps its colour. */
  parts?: Part[];
  plan?: Planned[];
  /** The expenses that were added by themselves. */
  automatic?: string[];
};

export type Split = { personal: Decimal; household: Decimal; total: Decimal };
export type CategoryTotal = Split & { key: string; name: string; icon: string | null };

const sum = (amounts: Decimal[]) => add('0', ...amounts);
const split = (entries: Entry[]): Split => {
  const personal = sum(entries.filter((e) => !e.household).map((e) => e.share));
  const household = sum(entries.filter((e) => e.household).map((e) => e.share));
  return { personal, household, total: add(personal, household) };
};

/** Your own currency first, then any others that this month or the months before it used. */
export function currenciesOf(month: Month): string[] {
  const used = [...month.entries, ...month.repayments, ...month.months, ...(month.moves ?? [])].map((x) => x.currency);
  return [month.currency, ...[...new Set(used)].filter((c) => c !== month.currency).sort()];
}

/** One currency's part of the month. Amounts in different currencies are never added together. */
export function reportFor(month: Month, currency: string) {
  const entries = month.entries.filter((e) => e.currency === currency);
  const repayments = month.repayments.filter((r) => r.currency === currency);
  const spent = entries.filter((e) => compare(e.share, '0') > 0);

  const groups = new Map<string, Entry[]>();
  for (const e of spent) {
    const key = e.category ?? (e.category_name ? `name:${e.category_name.trim().toLowerCase()}` : 'none');
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const categories: CategoryTotal[] = [...groups]
    .map(([key, inside]) => ({ key, name: inside[0].category_name ?? 'No category', icon: inside[0].icon, ...split(inside) }))
    .sort((a, b) => compare(b.total, a.total) || a.name.localeCompare(b.name));

  const budgets = month.budgets
    .filter((b) => b.currency === currency)
    .map((b) => {
      const used = sum(spent.filter((e) => b.category === null || e.category === b.category).map((e) => e.share));
      return { ...b, spent: used, left: subtract(b.amount, used) };
    });

  const moves = (month.moves ?? []).filter((m) => m.currency === currency);
  // What left your accounts: your own expenses, household bills you paid, money you paid back, and
  // what you put in parts.
  const out = [
    ...entries.map((e) => ({ account: e.account_name, amount: e.paid })),
    ...repayments.filter((r) => r.made).map((r) => ({ account: r.account_name, amount: r.amount })),
    ...moves.filter((m) => m.part).map((m) => ({ account: m.account_name, amount: m.amount })),
  ].filter((p) => compare(p.amount, '0') > 0);
  const accounts = [...new Set(out.map((p) => p.account))]
    .map((name) => ({ name, amount: sum(out.filter((p) => p.account === name).map((p) => p.amount)) }))
    .sort((a, b) => compare(b.amount, a.amount));

  return {
    ...split(spent),
    entries,
    categories,
    budgets,
    paid: {
      total: sum(out.map((p) => p.amount)),
      accounts,
      received: sum(repayments.filter((r) => !r.made).map((r) => r.amount)),
    },
  };
}

export type PartTotal = Part & { amount: Decimal; planned: Decimal | null; place: number };

/** Where the month's money went: spent, put in parts, or left over. Each amount is counted once. */
export function flowOf(month: Month, currency: string) {
  const moves = (month.moves ?? []).filter((m) => m.currency === currency);
  const planned = (part: string | null) =>
    month.plan?.find((p) => p.part === part && p.currency === currency)?.amount ?? null;
  const spending = split(month.entries.filter((e) => e.currency === currency));
  const received = sum(moves.filter((m) => m.part === null).map((m) => m.amount));
  const parts: PartTotal[] = (month.parts ?? [])
    .map((p, place) => ({ ...p, place, amount: sum(moves.filter((m) => m.part === p.id).map((m) => m.amount)), planned: planned(p.id) }))
    .filter((p) => compare(p.amount, '0') > 0 || p.planned);
  const aside = sum(parts.map((p) => p.amount));
  return {
    moves,
    received,
    expected: planned(null),
    spending,
    spent: spending.total,
    parts,
    aside,
    /** Below zero when more went out than came in. */
    left: subtract(received, add(spending.total, aside)),
  };
}

/** How much of the whole a part is, in whole percents. "≈" when it is not exactly that. */
export function percentOf(part: Decimal, whole: Decimal): string | null {
  if (compare(whole, '0') <= 0) return null;
  const scale = Math.max(digitsAfterPoint(part), digitsAfterPoint(whole));
  const [a, b] = [toUnits(part, scale) * 100n, toUnits(whole, scale)];
  if (a % b === 0n) return `${a / b}%`;
  return a < b ? 'under 1%' : `≈${(2n * a + b) / (2n * b)}%`;
}

/** The last `count` months up to `month`, oldest first, with empty ones filled in. */
export const lastMonths = (month: Month, currency: string, last: string, count: number): (Split & { month: string })[] =>
  Array.from({ length: count }, (_, i) => {
    const date = addMonths(last, i - count + 1);
    const found = month.months.find((m) => m.month === date && m.currency === currency);
    const { personal, household } = found ?? { personal: '0', household: '0' };
    return { month: date, personal, household, total: add(personal, household) };
  });

/** Round numbers for the side of a chart, from 0 to at least `largest`. */
export function ticksFor(largest: number): number[] {
  if (!(largest > 0)) return [0, 1];
  const rough = largest / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((n) => n * power >= rough)! * power;
  // Small steps such as 0.2 pick up stray digits when multiplied.
  return Array.from({ length: Math.ceil(largest / step) + 1 }, (_, i) => Number((i * step).toPrecision(12)));
}
