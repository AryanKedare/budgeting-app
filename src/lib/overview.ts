import { add, compare, subtract, suggestRepayments, type Decimal } from './money.ts';

export type Books = {
  id: string;
  name: string;
  currency: string;
  /** Who you are in this household's books. */
  me: string | undefined;
  people: { id: string; name: string; balance: Decimal }[];
};
export type Position = { currency: string; owed: Decimal; owe: Decimal; net: Decimal };
export type Payment = { household: string; householdName: string; currency: string; person: string; amount: Decimal; pay: boolean };

/** Your balance in one household: above zero you get money back. */
export const balanceIn = (books: Books): Decimal => books.people.find((p) => p.id === books.me)?.balance ?? '0';

/**
 * Where you stand in all of them together, your own currency first. Amounts in different
 * currencies are never added up, so each has a line of its own.
 */
export function positionsOf(all: Books[], own: string): Position[] {
  const currencies = [own, ...[...new Set(all.map((b) => b.currency))].filter((c) => c !== own).sort()];
  return currencies
    .map((currency) => {
      const balances = all.filter((b) => b.currency === currency).map(balanceIn);
      const owed = add('0', ...balances.filter((b) => compare(b, '0') > 0));
      const owe = subtract('0', add('0', ...balances.filter((b) => compare(b, '0') < 0)));
      return { currency, owed, owe, net: subtract(owed, owe) };
    })
    .filter((p) => p.currency === own || compare(p.owed, '0') > 0 || compare(p.owe, '0') > 0);
}

/** Who you pay, and who pays you, so that everybody is even. What you have to do comes first. */
export function paymentsOf(all: Books[]): Payment[] {
  const payments = all.flatMap((b) =>
    suggestRepayments(b.people.map((p) => ({ person: p.id, amount: p.balance })))
      .filter((r) => r.from === b.me || r.to === b.me)
      .map((r) => {
        const pay = r.from === b.me;
        const other = pay ? r.to : r.from;
        const person = b.people.find((p) => p.id === other)?.name ?? 'Someone';
        return { household: b.id, householdName: b.name, currency: b.currency, person, amount: r.amount, pay };
      }),
  );
  return [...payments.filter((p) => p.pay), ...payments.filter((p) => !p.pay)];
}
