import { isIcon } from '@/components/icon';
import { IconTile, Row } from '@/components/ui';
import { daysBetween, localDate, showDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import type { OwnCategory, OwnRecurring } from '@/lib/personal';
import type { Part } from '@/lib/report';
import { describeSchedule } from '@/lib/schedule';

type Props = { item: OwnRecurring; categories: OwnCategory[]; parts: Part[] };

/** Something of your own that adds itself, with the next date. */
export function RecurringRow({ item: r, categories, parts }: Props) {
  const icon = r.kind === 'income' ? 'income' : [...categories, ...parts].find((x) => x.id === (r.part ?? r.category))?.icon;
  // The year only where the date could be mistaken for this one's.
  const next = showDate(r.next_due, daysBetween(localDate(), r.next_due) > 300);
  return (
    <Row
      href={`/money/recurring/${r.id}`}
      leading={<IconTile name={isIcon(icon) ? icon : 'bills'} />}
      title={r.title}
      subtitle={`${next} · ${describeSchedule(r).toLowerCase()}`}
      value={`${r.kind === 'income' ? '+' : ''}${formatMoney(r.amount, r.currency)}`}
    />
  );
}
