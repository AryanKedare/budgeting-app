import type { RawBill } from '../../supabase/functions/read-bill/read-bill.ts';
import { isDate, localDate } from './dates.ts';
import { add, parseAmount, type Decimal } from './money.ts';
import { readPrintedQuantity, type TypedUnit } from './units.ts';

/**
 * A bill as read from a photo, ready for the form. Amounts are what the form's fields hold:
 * one that is unclear stays unclear or empty, so the form asks the person to fix it.
 */
export type ScannedBill = {
  shop: string;
  date?: string;
  currency?: string;
  /** `amount` is how much was bought, if the bill says so clearly. */
  items: { name: string; price: string; discount: string; amount?: { amount: string; unit: TypedUnit } }[];
  billDiscount: string;
  tax: string;
  tip: string;
  /** The total printed on the bill, to check the items against. */
  total?: Decimal;
};

/**
 * Takes a currency or tax letter off either end. Anything else that is not one plain amount,
 * like "2 x 1.50", becomes empty rather than being squeezed into a wrong number.
 */
function clean(amount: string): string {
  const bare = amount
    .trim()
    .replace(/^(-?)\s*(?:\p{L}+\.?|\p{Sc})\s*/u, '$1')
    .replace(/\s*(?:\p{L}+\.?|\p{Sc})(-?)$/u, '$1');
  const isOneAmount = /^-?\s*\d*[\d.,'’\s]*-?$/.test(bare) && !/\d\s+\d{1,2}(?!\d)/.test(bare);
  return isOneAmount ? bare.replace(/\s/g, '') : '';
}
const withoutSign = (amount: string) => clean(amount).replace(/-/g, '');
/** Leaves zero blank, as the form does. */
const optional = (amount: string) => (/^[0.,]*$/.test(withoutSign(amount)) ? '' : withoutSign(amount));

export function toForm(raw: RawBill): ScannedBill {
  const lines = raw.items
    .map((i) => ({ ...i, name: i.name.trim().slice(0, 120) }))
    .filter((i) => i.name || i.price.trim());
  // The form has no negative prices: a returned deposit or voucher comes off the whole bill.
  const isRefund = (price: string) => clean(price).includes('-') && parseAmount(withoutSign(price)) !== null;
  const refunds = lines.filter((i) => isRefund(i.price)).map((i) => parseAmount(withoutSign(i.price))!);
  const discount = optional(raw.bill_discount);
  const discountAmount = discount ? parseAmount(discount) : '0';

  return {
    shop: raw.shop.trim().slice(0, 120),
    date: isDate(raw.date) && raw.date <= localDate() ? raw.date : undefined,
    currency: /^[A-Z]{3}$/.test(raw.currency) ? raw.currency : undefined,
    items: lines
      .filter((i) => !isRefund(i.price))
      .map((i) => ({
        name: i.name,
        price: clean(i.price),
        discount: optional(i.discount),
        amount: readPrintedQuantity(i.quantity ?? '') ?? undefined,
      })),
    billDiscount: refunds.length > 0 && discountAmount !== null ? optional(add(discountAmount, ...refunds)) : discount,
    tax: optional(raw.tax),
    tip: optional(raw.tip),
    total: parseAmount(clean(raw.total)) ?? undefined,
  };
}
