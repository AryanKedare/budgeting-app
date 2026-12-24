import { getCalendars } from 'expo-localization';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';

import { CurrencyField } from '@/components/currency-field';
import { Button, Card, ErrorText, Field, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { createHousehold, getProfile } from '@/lib/households';

const timezone = getCalendars()[0]?.timeZone ?? 'UTC';

export default function NewHousehold() {
  const { data: profile } = useLoader(useCallback(() => getProfile(), []));
  const [name, setName] = useState('');
  const [chosenCurrency, setCurrency] = useState<string>();
  const currency = chosenCurrency ?? profile?.currency ?? '';
  const { run, busy, error } = useAction();

  const create = () =>
    run(async () => {
      const id = await createHousehold({ name: name.trim(), currency, timezone });
      router.replace(`/household/${id}`);
    });

  return (
    <Screen>
      <Card>
        <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Flat 4" maxLength={60} autoFocus />
        <CurrencyField
          label="Shared currency"
          hint="Used for this household's bills. Your own currency stays in your profile."
          value={currency}
          onChange={setCurrency}
        />
        <Field label="Time zone" value={timezone} editable={false} />
        <ErrorText>{error}</ErrorText>
        <Button
          label="Create household"
          onPress={create}
          busy={busy}
          disabled={!name.trim() || !/^[A-Z]{3}$/.test(currency)}
        />
      </Card>
    </Screen>
  );
}
