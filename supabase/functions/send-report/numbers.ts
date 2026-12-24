/** What the database worked out for one month. Amounts are text, so no digit is ever changed by rounding. */
export type CurrencyReport = {
  currency: string;
  total: string;
  /** The month before. */
  before: string;
  count: number;
  /** Your own report only: what came in, and what went to savings and other parts. */
  received: string | null;
  aside: string | null;
  categories: { name: string; amount: string; before: string }[];
  budgets: { name: string; amount: string; spent: string }[];
  /** Up to six months, ending with this one. Months without spending are left out. */
  months: { month: string; amount: string }[];
  people: { name: string; paid: string; share: string }[];
};
export type MoneyReport = { name?: string; currencies: CurrencyReport[] };
export type AppMonth = { month: string; joined: number; groups: number; shared: number; own: number };
export type AppReport = {
  people: number;
  unconfirmed: number;
  active: number;
  households: number;
  trips: number;
  files: number;
  file_bytes: number;
  database_bytes: number;
  months: AppMonth[];
};

/** "EUR 1,234.50". Codes instead of signs, because a PDF's own letters have no ₹. */
export function money(amount: string, currency: string): string {
  const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  const [whole, rest = ''] = amount.replace('-', '').split('.');
  const fraction = rest.replace(/0+$/, '').padEnd(digits, '0');
  const grouped = whole.replace(currency === 'INR' ? /\B(?=(\d{2})*\d{3}$)/g : /\B(?=(\d{3})+$)/g, ',');
  return `${amount.startsWith('-') ? '-' : ''}${currency} ${grouped}${fraction ? `.${fraction}` : ''}`;
}

const scale = 6;
const exact = (amount: string) => {
  const [whole, rest = ''] = amount.replace('-', '').split('.');
  return BigInt(whole + rest.slice(0, scale).padEnd(scale, '0')) * (amount.startsWith('-') ? -1n : 1n);
};
/** a - b, exactly. */
export function minus(a: string, b: string): string {
  const units = exact(a) - exact(b);
  const digits = String(units < 0n ? -units : units).padStart(scale + 1, '0');
  return `${units < 0n ? '-' : ''}${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
}
export const isZero = (amount: string) => exact(amount) === 0n;

const [year, month] = [(date: string) => Number(date.slice(0, 4)), (date: string) => Number(date.slice(5, 7))];
const named = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(Date.UTC(year(date), month(date) - 1, 1)).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
export const monthName = (date: string) => named(date, { month: 'long', year: 'numeric' });
export const shortMonth = (date: string) => named(date, { month: 'short' });
export const monthBefore = (date: string) => new Date(Date.UTC(year(date), month(date) - 2, 1)).toISOString().slice(0, 10);

/** "EUR 40.10 more than in November 2026". */
export function change(now: string, before: string, currency: string, since: string): string {
  const difference = minus(now, before);
  if (isZero(difference)) return `the same as in ${monthName(since)}`;
  return `${money(difference.replace('-', ''), currency)} ${difference.startsWith('-') ? 'less' : 'more'} than in ${monthName(since)}`;
}

const times = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export const bytes = (size: number) =>
  size < 1_000_000_000 ? `${(size / 1_000_000).toFixed(1)} MB` : `${(size / 1_000_000_000).toFixed(2)} GB`;

/**
 * The month as sentences, for the text model. It has no names of people, titles of expenses, shops, accounts or
 * email addresses, only categories and amounts.
 */
export function moneyFacts(report: MoneyReport, date: string, soFar: boolean): string[] {
  const since = monthBefore(date);
  const facts = report.currencies.flatMap((c) => {
    const show = (amount: string) => money(amount, c.currency);
    const hadBefore = !isZero(c.before);
    return [
      `Spent in ${monthName(date)}: ${show(c.total)} in ${times(c.count, 'expense')}.`,
      hadBefore ? `That is ${change(c.total, c.before, c.currency, since)}, when it was ${show(c.before)}.` : `Nothing was recorded in ${monthName(since)}, so there is nothing to compare with.`,
      ...(c.received ? [`Income received: ${show(c.received)}.`] : []),
      ...(c.aside ? [`Put into savings and other parts: ${show(c.aside)}.`] : []),
      ...(c.received ? [`Income minus spending and money put aside: ${show(minus(minus(c.received, c.total), c.aside ?? '0'))}.`] : []),
      ...c.categories.slice(0, 12).map((x) => `Category "${x.name.slice(0, 40)}": ${show(x.amount)}${hadBefore ? `, ${change(x.amount, x.before, c.currency, since)}` : ''}.`),
      ...c.budgets.slice(0, 12).map((b) => {
        const left = minus(b.amount, b.spent);
        return `Budget "${b.name.slice(0, 40)}" of ${show(b.amount)}: ${show(b.spent)} spent, ${show(left.replace('-', ''))} ${left.startsWith('-') ? 'over it' : 'left'}.`;
      }),
      ...c.months.filter((m) => m.month < since).map((m) => `Spent in ${monthName(m.month)}: ${show(m.amount)}.`),
    ];
  });
  return [...unfinished(date, soFar), ...facts];
}

/** Otherwise half a month looks like a cheap one. */
const unfinished = (date: string, soFar: boolean) =>
  soFar ? [`${monthName(date)} is not over yet, so its numbers are only what is recorded so far. Say "so far" when you compare it with a whole month.`] : [];

export function appFacts(report: AppReport, soFar: boolean): string[] {
  const [before, now] = report.months.slice(-2);
  const line = (what: string, key: 'joined' | 'groups' | 'shared' | 'own') =>
    `${what} in ${monthName(now.month)}: ${now[key]}. In ${monthName(before.month)}: ${before[key]}.`;
  return [
    ...unfinished(now.month, soFar),
    `People with an account now: ${report.people}, of whom ${report.unconfirmed} have not confirmed their email address.`,
    `People who used the app in the last 30 days: ${report.active}.`,
    `Households now: ${report.households}. Trips now: ${report.trips}.`,
    line('People who joined', 'joined'),
    line('Households and trips created', 'groups'),
    line('Shared expenses added', 'shared'),
    line('Own expenses added', 'own'),
    `Database size: ${bytes(report.database_bytes)}. Supabase's free plan includes 500 MB.`,
    `Attached bills: ${times(report.files, 'file')}, ${bytes(report.file_bytes)}. Supabase's free plan includes 1 GB.`,
  ];
}
