import { getCalendars } from 'expo-localization';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';

import { CurrencyField } from '@/components/currency-field';
import { ThemedText } from '@/components/themed-text';
import { TripDates } from '@/components/trip-dates';
import { Button, Card, ErrorText, Field, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { addDays, isDate, localDate } from '@/lib/dates';
import { createTrip, getProfile } from '@/lib/households';

const timezone = getCalendars()[0]?.timeZone ?? 'UTC';

export default function NewTrip() {
  const { data: profile } = useLoader(useCallback(() => getProfile(), []));
  const [name, setName] = useState('');
  const [dates, setDates] = useState(() => ({ starts_on: localDate(), ends_on: addDays(localDate(), 6) }));
  const [chosenCurrency, setCurrency] = useState<string>();
  const currency = chosenCurrency ?? profile?.currency ?? '';
  const { run, busy, error } = useAction();
  const { starts_on, ends_on } = dates;
  const datesFine = isDate(starts_on) && isDate(ends_on) && ends_on >= starts_on && ends_on >= localDate();

  const create = () =>
    run(async () => {
      const id = await createTrip({ name: name.trim(), currency, timezone, starts_on, ends_on });
      router.replace(`/household/${id}`);
    });

  return (
    <Screen>
      <ThemedText themeColor="textSecondary">
        A shared space for a while. Split what a trip costs with the people on it, apart from your household.
      </ThemedText>
      <Card>
        <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Lisbon" maxLength={60} autoFocus />
        <TripDates dates={dates} onChange={setDates} timezone={timezone} />
        <CurrencyField
          label="Shared currency"
          hint="Used for everything on this trip. Amounts are never converted."
          value={currency}
          onChange={setCurrency}
        />
        <ErrorText>{error}</ErrorText>
        <Button
          label="Create trip"
          onPress={create}
          busy={busy}
          disabled={!name.trim() || !datesFine || !/^[A-Z]{3}$/.test(currency)}
        />
      </Card>
    </Screen>
  );
}
