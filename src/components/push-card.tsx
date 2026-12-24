import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { openPhoneSettings, pushStatus, turnOnPush, type PushStatus } from '@/lib/push';

const words: Record<PushStatus, string> = {
  on: 'This phone gets notifications.',
  ask: 'Hear about it when somebody adds to the list or a bill is due. The messages pass through Expo and Google or Apple on their way to your phone.',
  blocked: 'Notifications from this app are turned off in your phone’s settings.',
  'not-set-up': 'This copy of the app cannot get notifications yet. The README has the steps.',
  'not-a-phone': 'Notifications arrive in the app on your phone. What you choose here counts there too.',
};

const putOff = 'push-not-now';

/** Turning notifications on for this phone. As a `prompt` it only shows when there is something to ask. */
export function PushCard({ prompt }: { prompt?: boolean }) {
  const { data: status, reload } = useLoader(pushStatus);
  const { run, busy, error } = useAction();
  const [later, setLater] = useState(() => Boolean(localStorage.getItem(putOff)));

  // Coming back from the phone's settings.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void reload();
    });
    return () => subscription.remove();
  }, [reload]);

  if (!status || (prompt && (status !== 'ask' || later))) return null;
  return (
    <Card title={prompt ? 'Get notifications?' : 'This device'}>
      <ThemedText themeColor="textSecondary">{words[status]}</ThemedText>
      <ErrorText>{error}</ErrorText>
      {status === 'ask' ? (
        <Button
          label="Turn on notifications"
          icon="notifications"
          busy={busy}
          onPress={() =>
            run(async () => {
              await turnOnPush();
              await reload();
            })
          }
        />
      ) : null}
      {status === 'blocked' ? (
        <Button kind="secondary" label="Open phone settings" onPress={() => run(async () => openPhoneSettings())} />
      ) : null}
      {prompt ? (
        <Button
          kind="plain"
          label="Not now"
          disabled={busy}
          onPress={() => {
            localStorage.setItem(putOff, 'yes');
            setLater(true);
          }}
        />
      ) : null}
    </Card>
  );
}
