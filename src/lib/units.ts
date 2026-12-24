import { currencyDigits, digitsAfterPoint, formatMoney, fromUnits, parseAmount, toUnits, type Decimal } from './money.ts';

/** What an item's stock and prices are counted in. */
export type Unit = 'kg' | 'l' | 'piece';
/** What people can type. Grams and millilitres are stored as exact parts of a kilo or litre. */
export type TypedUnit = Unit | 'g' | 'ml';
export type Priced = { price: Decimal; quantity: Decimal };

export const unitNames: Record<Unit, string> = { kg: 'Weight (kg)', l: 'Volume (litres)', piece: 'Pieces' };
export const typedUnits: Record<Unit, TypedUnit[]> = { kg: ['kg', 'g'], l: ['l', 'ml'], piece: ['piece'] };
export const baseUnit = (unit: TypedUnit): Unit => (unit === 'g' ? 'kg' : unit === 'ml' ? 'l' : unit);

const trim = (amount: Decimal) => (amount.includes('.') ? amount.replace(/\.?0+$/, '') : amount);
/** Moves the decimal point `places` to the left, which is exact. */
const shrink = (amount: Decimal, places: number) => {
  const digits = digitsAfterPoint(amount);
  return trim(fromUnits(toUnits(amount, digits), digits + places));
};

/** Reads a typed amount into the item's own unit. Null if it is unclear, or nothing at all. */
export function parseQuantity(typed: string, unit: TypedUnit): Decimal | null {
  const amount = parseAmount(typed);
  if (amount === null || /^[0.]*$/.test(amount) || amount.split('.')[0].length > 9) return null;
  return unit === baseUnit(unit) ? trim(amount) : shrink(amount, 3);
}

/** "1.5 kg", "500 g", "6 pieces". */
export function showQuantity(quantity: Decimal, unit: Unit): string {
  const amount = trim(quantity);
  if (unit === 'piece') return `${amount} ${amount === '1' ? 'piece' : 'pieces'}`;
  if (amount.startsWith('0.')) {
    const scale = Math.max(3, digitsAfterPoint(amount));
    return `${trim(fromUnits(toUnits(amount, scale), scale - 3))} ${unit === 'kg' ? 'g' : 'ml'}`;
  }
  return `${amount} ${unit === 'l' ? 'L' : unit}`;
}

/** Which is cheaper for the same amount. Never divides, so it is exact even when a price per kilo has no end. */
export function comparePriced(a: Priced, b: Priced): -1 | 0 | 1 {
  const price = Math.max(digitsAfterPoint(a.price), digitsAfterPoint(b.price));
  const quantity = Math.max(digitsAfterPoint(a.quantity), digitsAfterPoint(b.quantity));
  const difference =
    toUnits(a.price, price) * toUnits(b.quantity, quantity) - toUnits(b.price, price) * toUnits(a.quantity, quantity);
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

/** The price of one kilo, litre or piece. `exact` is false when it never ends, as in 7.00 for 3 kg. */
export function perUnit({ price, quantity }: Priced, currency: string): { amount: Decimal; exact: boolean } {
  const top = toUnits(price, digitsAfterPoint(price)) * 10n ** BigInt(digitsAfterPoint(quantity));
  const bottom = toUnits(quantity, digitsAfterPoint(quantity)) * 10n ** BigInt(digitsAfterPoint(price));
  for (let digits = 0; digits <= 6; digits++) {
    const scaled = top * 10n ** BigInt(digits);
    if (scaled % bottom === 0n) return { amount: fromUnits(scaled / bottom, digits), exact: true };
  }
  const digits = currencyDigits(currency) + 1;
  const scaled = top * 10n ** BigInt(digits);
  return { amount: fromUnits((2n * scaled + bottom) / (2n * bottom), digits), exact: false };
}

/** "€2.25/kg", or "≈ €2.333/kg" when it does not end. */
export function showPerUnit(priced: Priced, unit: Unit, currency: string): string {
  const { amount, exact } = perUnit(priced, currency);
  const money = `${exact ? '' : '≈ '}${formatMoney(amount, currency)}`;
  return unit === 'piece' ? `${money} each` : `${money}/${unit === 'l' ? 'L' : unit}`;
}

/** Reads an amount as printed on a receipt: "0.532 kg", "2 x 500 g", "6". Null if it is anything else. */
export function readPrintedQuantity(text: string): { amount: string; unit: TypedUnit } | null {
  const found = /^(?:(\d{1,3})\s*[x×*]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|l|pcs?|pieces?|st|stk)?\.?$/i.exec(text.trim());
  if (!found) return null;
  const each = parseAmount(found[2]);
  if (each === null) return null;
  const printed = found[3]?.toLowerCase() ?? '';
  const times = BigInt(found[1] ?? 1) * (printed === 'cl' ? 10n : 1n);
  const scale = digitsAfterPoint(each);
  const amount = trim(fromUnits(toUnits(each, scale) * times, scale));
  const unit = printed === 'cl' ? 'ml' : ['kg', 'g', 'l', 'ml'].includes(printed) ? (printed as TypedUnit) : 'piece';
  return /^0*$/.test(amount) ? null : { amount, unit };
}
