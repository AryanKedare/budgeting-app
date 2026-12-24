import { isIcon } from '@/components/icon';
import { IconTile, Row } from '@/components/ui';
import { showDate } from '@/lib/dates';
import { compare, formatMoney, type Decimal } from '@/lib/money';
import type { Entry } from '@/lib/report';
import { useSession } from '@/lib/session';

/** Something you spent on, by yourself or as your part of a shared bill. Opens the expense. */
export function EntryRow({ entry: e, elsewhere }: { entry: Entry; elsewhere?: boolean }) {
  const { households } = useSession();
  const show = (amount: Decimal) => formatMoney(amount, e.currency);
  // Somebody who has moved out keeps their own past, but can no longer open the household.
  const isOpen = !e.household || households?.some((h) => h.id === e.household);
  const paid = compare(e.paid, '0') > 0;
  return (
    <Row
      href={isOpen ? (e.household ? `/household/${e.household}/expense/${e.id}` : `/money/expense/${e.id}`) : undefined}
      elsewhere={elsewhere || Boolean(e.household)}
      leading={<IconTile name={isIcon(e.icon) ? e.icon : e.category_name ? 'other' : 'expenses'} />}
      title={e.title}
      subtitle={`${showDate(e.spent_on, false)} · ${e.household_name ?? 'only yours'}${e.files > 0 ? ' · bill attached' : ''}`}
      value={show(e.share)}
      note={e.household ? (paid ? `you paid ${show(e.paid)}` : 'your part') : (e.account_name ?? undefined)}
    />
  );
}
