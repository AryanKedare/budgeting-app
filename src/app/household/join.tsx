import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, ErrorText, Field, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { joinHousehold } from '@/lib/households';

export default function JoinHousehold() {
  const [code, setCode] = useState('');
  const { run, busy, error } = useAction();
  const join = () =>
    run(async () => {
      const id = await joinHousehold(code);
      router.replace(`/household/${id}`);
    });

  return (
    <Screen>
      <Card>
        <Field
          label="Invite code"
          hint="Ask an admin of the household or trip for this. Codes last 7 days."
          value={code}
          onChangeText={setCode}
          placeholder="A1B2-C3D4-E5F6"
          autoCapitalize="characters"
          autoCorrect={false}
          autoFocus
        />
        <ErrorText>{error}</ErrorText>
        <Button label="Join" onPress={join} busy={busy} disabled={!code.trim()} />
      </Card>
    </Screen>
  );
}
