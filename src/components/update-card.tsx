import * as Updates from 'expo-updates';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText } from '@/components/ui';
import { useAction } from '@/hooks/use-action';

/** Opening the app always looks for a new version. Coming back to it looks again after this long. */
const again = 60 * 60 * 1000;

/** Looks for a new version and downloads it. It runs from the next start, or when somebody taps Restart. */
async function getUpdate() {
  const found = await Updates.checkForUpdateAsync();
  if (found.isAvailable || found.isRollBackToEmbedded) await Updates.fetchUpdateAsync();
}

/**
 * New versions of the app, without a new APK. As a `prompt` it only shows once one is downloaded. It never
 * restarts by itself, because somebody may be halfway through a bill. update-card.web.tsx is the browser's version.
 */
export function UpdateCard({ prompt }: { prompt?: boolean }) {
  const { isUpdatePending, isDownloading, isChecking } = Updates.useUpdates();
  const { run, busy, error } = useAction();
  const [looked, setLooked] = useState(false);
  const [later, setLater] = useState(false);
  const last = useRef(0);

  useEffect(() => {
    if (!prompt || !Updates.isEnabled) return;
    last.current = Date.now();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || Date.now() - last.current < again) return;
      last.current = Date.now();
      // Nobody asked for this, so being offline is not worth a message.
      getUpdate().catch(() => {});
    });
    return () => subscription.remove();
  }, [prompt]);

  if (!Updates.isEnabled || (prompt && (!isUpdatePending || later))) return null;

  const restart = () => run(() => Updates.reloadAsync());
  const look = () =>
    run(async () => {
      setLooked(false);
      try {
        await getUpdate();
      } catch {
        throw new Error('Could not look for a new version. Check your connection and try again.');
      }
      setLooked(true);
    });

  const ready = 'A new version is downloaded. Restart to use it now, or carry on and get it the next time the app starts.';
  return (
    <Card title={prompt ? 'Update ready' : 'This app'}>
      {prompt ? null : <ThemedText>Version {Updates.runtimeVersion}</ThemedText>}
      {isUpdatePending ? (
        <ThemedText themeColor="textSecondary">{ready}</ThemedText>
      ) : looked ? (
        <ThemedText themeColor="textSecondary">You have the newest version.</ThemedText>
      ) : null}
      <ErrorText>{error}</ErrorText>
      {isUpdatePending ? (
        <Button label="Restart now" busy={busy} onPress={restart} />
      ) : (
        <Button kind="secondary" label="Check for updates" busy={busy || isChecking || isDownloading} onPress={look} />
      )}
      {prompt ? <Button kind="plain" label="Later" disabled={busy} onPress={() => setLater(true)} /> : null}
    </Card>
  );
}
