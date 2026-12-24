import { DateField } from '@/components/date-field';
import { ThemedText } from '@/components/themed-text';
import { ErrorText } from '@/components/ui';
import { cityOf } from '@/lib/alerts';
import { addDays, daysBetween, isDate, todayIn } from '@/lib/dates';

export type TripDays = { starts_on: string; ends_on: string };
type Props = { dates: TripDays; onChange: (dates: TripDays) => void; timezone: string };

/** The first and last day of a trip. Moving the first day moves the last one along when it has to. */
export function TripDates({ dates, onChange, timezone }: Props) {
  const { starts_on, ends_on } = dates;
  const complete = isDate(starts_on) && isDate(ends_on);
  const start = (day: string) => {
    const passed = complete && isDate(day) && day > ends_on;
    onChange({ starts_on: day, ends_on: passed ? addDays(day, Math.max(0, daysBetween(starts_on, ends_on))) : ends_on });
  };
  const today = todayIn(timezone);
  const lengths = isDate(starts_on)
    ? [
        { label: '3 days', date: addDays(starts_on, 2) },
        { label: '1 week', date: addDays(starts_on, 6) },
        { label: '2 weeks', date: addDays(starts_on, 13) },
      ].filter((l) => l.date >= today)
    : [];

  return (
    <>
      <DateField label="First day" value={starts_on} onChange={start} quick={[]} />
      <DateField
        label="Last day"
        value={ends_on}
        from={starts_on}
        onChange={(day) => onChange({ starts_on, ends_on: day })}
        quick={lengths}
      />
      {complete && ends_on < starts_on ? <ErrorText>A trip cannot end before it starts.</ErrorText> : null}
      <ThemedText type="small" themeColor="textSecondary">
        {complete && ends_on < today
          ? 'The last day has passed, so the trip is closed.'
          : `After the last day, at midnight in ${cityOf(timezone)}, expenses close and only settling up is left. Nothing is deleted.`}
      </ThemedText>
    </>
  );
}
