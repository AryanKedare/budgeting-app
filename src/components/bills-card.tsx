import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { confirm } from '@/components/confirm';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import { chooseBill, photographBill, removeBill, uploadBill, type PickedBill, type Shelf } from '@/lib/bills';

type Props = {
  shelf: Shelf;
  /** The household's id, or your own for a private expense. */
  owner: string;
  expense: string;
  links: { path: string; url: string }[];
  canEdit: boolean;
  reload: () => Promise<void>;
};

/** The bills attached to an expense, and ways to add more. */
export function BillsCard({ shelf, owner, expense, links, canEdit, reload }: Props) {
  const theme = useTheme();
  const { run, busy, error } = useAction();
  const attach = (picked: PickedBill) =>
    run(async () => {
      await uploadBill(shelf, owner, expense, picked);
      await reload();
    });
  const remove = async (path: string) => {
    if (!(await confirm('Remove this bill?', 'The file will be deleted. It cannot be undone.', 'Remove'))) return;
    await run(async () => {
      await removeBill(shelf, path);
      await reload();
    });
  };

  if (!canEdit && links.length === 0) return null;
  return (
    <Card title="Attached bills">
      {links.map(({ path, url }, i) => {
        const isPdf = path.endsWith('.pdf');
        return (
          <View key={path} style={styles.file}>
            <Pressable
              role="link"
              accessibilityLabel={`Open bill ${i + 1}`}
              style={styles.preview}
              onPress={() => WebBrowser.openBrowserAsync(url)}>
              {isPdf ? <Icon name="attachment" color={theme.accent} /> : <Image source={{ uri: url, cacheKey: path }} style={styles.image} contentFit="cover" alt={`Photo of bill ${i + 1}`} />}
              <ThemedText themeColor="accent">{isPdf ? 'Open PDF' : 'Open photo'}</ThemedText>
            </Pressable>
            {canEdit ? (
              <Button
                small
                kind="danger"
                label="Remove"
                accessibilityLabel={`Remove bill ${i + 1}`}
                onPress={() => remove(path)}
                disabled={busy}
              />
            ) : null}
          </View>
        );
      })}
      {canEdit ? <AttachButtons onPick={attach} busy={busy} /> : null}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

/** Take a photo, or choose a photo or PDF. A browser's file chooser offers its camera by itself. */
export function AttachButtons({ onPick, busy }: { onPick: (bill: PickedBill) => Promise<void> | void; busy?: boolean }) {
  const { run, busy: picking, error } = useAction();
  const pick = (from: () => Promise<PickedBill | null>) =>
    run(async () => {
      const picked = await from();
      if (picked) await onPick(picked);
    });
  return (
    <>
      {Platform.OS === 'web' ? null : (
        <Button kind="secondary" icon="camera" label="Take a photo" onPress={() => pick(photographBill)} disabled={busy || picking} />
      )}
      <Button
        kind="secondary"
        icon="attachment"
        label="Attach a photo or PDF"
        onPress={() => pick(chooseBill)}
        busy={busy}
        disabled={picking}
      />
      <ErrorText>{error}</ErrorText>
    </>
  );
}

const styles = StyleSheet.create({
  file: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  preview: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 48, flexShrink: 1 },
  image: { width: 64, height: 64, borderRadius: Radius.picture },
});
