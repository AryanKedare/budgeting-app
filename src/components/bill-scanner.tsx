import { Platform, View } from 'react-native';

import { confirm } from '@/components/confirm';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ChipRow, ErrorText } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { photographBill, pickPhoto, scanBill, type PickedBill } from '@/lib/bills';
import type { ScannedBill } from '@/lib/scan';

type Props = {
  household: string;
  currency: string;
  /** True once something is typed in that a scan would replace. */
  hasItems: boolean;
  scanned?: ScannedBill;
  attach: boolean;
  onAttach: (attach: boolean) => void;
  onScan: (scan: ScannedBill, photo: PickedBill) => void;
};

/** Reads the items off a photo of a bill, for the person to check. */
export function BillScanner({ household, currency, hasItems, scanned, attach, onAttach, onScan }: Props) {
  const { run, busy, error } = useAction();
  const scan = (pick: () => Promise<PickedBill | null>) =>
    run(async () => {
      if (hasItems && !(await confirm('Replace the items?', 'Scanning replaces the items you have entered.', 'Scan'))) return;
      const photo = await pick();
      if (photo) onScan(await scanBill(household, photo), photo);
    });
  const count = scanned?.items.length ?? 0;

  return (
    <Card title="Scan a bill">
      <ThemedText type="small" themeColor="textSecondary">
        {busy
          ? 'Reading the bill. This usually takes a few seconds, but can take a minute when the reader is busy.'
          : 'The photo is sent to Groq, an AI service, to read the items. It can make mistakes, so check them before saving.'}
      </ThemedText>
      {Platform.OS === 'web' ? null : (
        <Button kind="secondary" icon="camera" label="Take a photo" onPress={() => scan(photographBill)} disabled={busy} />
      )}
      <Button kind="secondary" icon="photo" label="Choose a photo" onPress={() => scan(pickPhoto)} busy={busy} />
      <ErrorText>{error}</ErrorText>
      {scanned && !busy ? (
        <View aria-live="polite">
          <ThemedText>
            {`Found ${count} ${count === 1 ? 'item' : 'items'}. Check them, then choose who shares each one.`}
          </ThemedText>
        </View>
      ) : null}
      {scanned?.currency && scanned.currency !== currency ? (
        <ErrorText>
          {`This bill looks like it is in ${scanned.currency}, but expenses here are in ${currency}. Amounts are not converted.`}
        </ErrorText>
      ) : null}
      {scanned ? (
        <ChipRow label="Keep this photo with the expense?">
          <Chip label="Yes" accessibilityLabel="Keep the photo" selected={attach} onPress={() => onAttach(true)} />
          <Chip label="No" accessibilityLabel="Do not keep the photo" selected={!attach} onPress={() => onAttach(false)} />
        </ChipRow>
      ) : null}
    </Card>
  );
}
