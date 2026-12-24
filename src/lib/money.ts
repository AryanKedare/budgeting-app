/**
 * Exact money arithmetic.
 *
 * Amounts are decimal strings ("12.50"), never JavaScript numbers, because numbers
 * cannot hold most decimals exactly. Inside, they become whole units (cents, or finer
 * if someone typed more decimals) as BigInt.
 */
export type Decimal = string;

const noCents = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);
const threeDecimals = new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']);
const symbols: Record<string, string> = { EUR: '€', INR: '₹', USD: '$', GBP: '£' };

export const currencyDigits = (currency: string) => (noCents.has(currency) ? 0 : threeDecimals.has(currency) ? 3 : 2);
export const digitsAfterPoint = (amount: Decimal) => amount.split('.')[1]?.length ?? 0;

export function toUnits(amount: Decimal, scale: number): bigint {
  const [whole, fraction = ''] = amount.split('.');
  return BigInt(whole + fraction.padEnd(scale, '0'));
}

export function fromUnits(units: bigint, scale: number): Decimal {
  const digits = (units < 0n ? -units : units).toString().padStart(scale + 1, '0');
  const sign = units < 0n ? '-' : '';
  if (scale === 0) return sign + digits;
  return `${sign}${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
}

export function add(...amounts: Decimal[]): Decimal {
  const scale = Math.max(0, ...amounts.map(digitsAfterPoint));
  return fromUnits(amounts.reduce((sum, a) => sum + toUnits(a, scale), 0n), scale);
}

export function subtract(a: Decimal, b: Decimal): Decimal {
  const scale = Math.max(digitsAfterPoint(a), digitsAfterPoint(b));
  return fromUnits(toUnits(a, scale) - toUnits(b, scale), scale);
}

export function compare(a: Decimal, b: Decimal): -1 | 0 | 1 {
  const scale = Math.max(digitsAfterPoint(a), digitsAfterPoint(b));
  const difference = toUnits(a, scale) - toUnits(b, scale);
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

/** Shown when `parseAmount` cannot read what was typed. */
export const amountHelp = 'Type an amount like 1234.50, with no thousands separator.';

/**
 * Reads what someone typed, with either a point or a comma for decimals. Returns null
 * if it is not a clear amount: "1,234" could be 1234 or 1.234, so it is refused.
 */
export function parseAmount(typed: string): Decimal | null {
  const text = typed.replace(/[\s'’]/g, '');
  if (!/^[\d.,]*\d[\d.,]*$/.test(text)) return null;
  const commas = text.split(',').length - 1;
  const points = text.split('.').length - 1;

  let whole = text;
  let fraction = '';
  if (commas && points) {
    const at = Math.max(text.lastIndexOf(','), text.lastIndexOf('.'));
    whole = text.slice(0, at);
    fraction = text.slice(at + 1);
    if (whole.includes(text[at])) return null;
  } else if (commas === 1 || points === 1) {
    [whole, fraction] = text.split(/[.,]/);
    if (commas && fraction.length === 3 && !/^0*$/.test(whole)) return null;
  }
  // Thousands separators must sit where they belong, including Indian 12,34,567.
  if (/[.,]/.test(whole)) {
    if (!/^\d{1,3}([.,]\d{2,3})*[.,]\d{3}$/.test(whole)) return null;
    whole = whole.replace(/[.,]/g, '');
  }
  whole = whole.replace(/^0+(?=\d)/, '') || '0';
  if (whole.length > 12 || fraction.length > 6) return null;
  return fraction ? `${whole}.${fraction}` : whole;
}

export function formatMoney(amount: Decimal, currency: string): string {
  const digits = currencyDigits(currency);
  const negative = amount.startsWith('-');
  const [whole, rawFraction = ''] = amount.replace('-', '').split('.');
  // Show extra decimals only where somebody typed them.
  const fraction = rawFraction.replace(/0+$/, '').padEnd(digits, '0');
  const grouped =
    currency === 'INR'
      ? whole.replace(/\B(?=(\d{2})*\d{3}$)/g, ',')
      : whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return `${negative ? '-' : ''}${symbols[currency] ?? `${currency} `}${grouped}${fraction ? `.${fraction}` : ''}`;
}

// Splitting ------------------------------------------------------------------

export type Bill = {
  items: { price: Decimal; discount: Decimal; people: string[] }[];
  billDiscount: Decimal;
  tax: Decimal;
  tip: Decimal;
};

export type Split = {
  /** Items after their own discounts. */
  subtotal: Decimal;
  total: Decimal;
  shares: { person: string; amount: Decimal }[];
  /** People who pay one cent more because the total does not divide evenly. */
  extra: string[];
};

const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? a : gcd(b, a % b));

/**
 * Splits each item between its people. The bill discount, tax and tip follow in
 * proportion to what each person had. Nothing is rounded away: leftover cents go to
 * the people closest to the next cent, and `priority` (the payer first) breaks ties.
 */
export function splitBill(bill: Bill, currency: string, priority: string[] = []): Split {
  if (bill.items.length === 0) throw new Error('no_items');
  const amounts = [bill.billDiscount, bill.tax, bill.tip, ...bill.items.flatMap((i) => [i.price, i.discount])];
  const scale = Math.max(currencyDigits(currency), ...amounts.map(digitsAfterPoint));
  const units = (amount: Decimal) => toUnits(amount, scale);

  // Shares of items are fractions, so count them over a common denominator.
  const denominator = bill.items.reduce((lcm, item) => {
    if (item.people.length === 0) throw new Error('item_needs_people');
    const n = BigInt(item.people.length);
    return (lcm * n) / gcd(lcm, n);
  }, 1n);

  let subtotal = 0n;
  const had = new Map<string, bigint>();
  for (const item of bill.items) {
    const net = units(item.price) - units(item.discount);
    if (net < 0n) throw new Error('discount_too_big');
    subtotal += net;
    for (const person of item.people) {
      had.set(person, (had.get(person) ?? 0n) + (net * denominator) / BigInt(item.people.length));
    }
  }
  if (units(bill.billDiscount) > subtotal) throw new Error('discount_too_big');
  const total = subtotal - units(bill.billDiscount) + units(bill.tax) + units(bill.tip);

  // If every item was free, share what is left (a tip, say) equally.
  const free = subtotal === 0n;
  const whole = free ? BigInt(had.size) : subtotal * denominator;
  const shares = [...had].map(([person, amount]) => {
    const exact = total * (free ? 1n : amount);
    return { person, units: exact / whole, remainder: exact % whole };
  });

  const leftover = total - shares.reduce((sum, s) => sum + s.units, 0n);
  const rank = (person: string) => (priority.includes(person) ? priority.indexOf(person) : priority.length);
  const extra = [...shares]
    .sort((a, b) => (a.remainder === b.remainder ? rank(a.person) - rank(b.person) : a.remainder > b.remainder ? -1 : 1))
    .slice(0, Number(leftover));
  for (const share of extra) share.units += 1n;

  return {
    subtotal: fromUnits(subtotal, scale),
    total: fromUnits(total, scale),
    shares: shares.map((s) => ({ person: s.person, amount: fromUnits(s.units, scale) })),
    extra: extra.map((s) => s.person),
  };
}

// Settling up ----------------------------------------------------------------

export type Balance = { person: string; amount: Decimal };
export type Repayment = { from: string; to: string; amount: Decimal };

/** Payments that clear all balances. Positive means the person is owed money. */
export function suggestRepayments(balances: Balance[]): Repayment[] {
  const scale = Math.max(0, ...balances.map((b) => digitsAfterPoint(b.amount)));
  const open = balances.map((b) => ({ person: b.person, units: toUnits(b.amount, scale) }));
  const payments: Repayment[] = [];
  for (;;) {
    open.sort((a, b) => (a.units < b.units ? -1 : a.units > b.units ? 1 : 0));
    const debtor = open[0];
    const creditor = open[open.length - 1];
    if (!debtor || debtor.units >= 0n || creditor.units <= 0n) return payments;
    const amount = -debtor.units < creditor.units ? -debtor.units : creditor.units;
    debtor.units += amount;
    creditor.units -= amount;
    payments.push({ from: debtor.person, to: creditor.person, amount: fromUnits(amount, scale) });
  }
}
