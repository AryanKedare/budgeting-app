import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { confirm } from '@/components/confirm';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Line, Loading, Screen } from '@/components/ui';
import { Spacing, WideLayoutWidth } from '@/constants/theme';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { billLinks, chooseBill, photographBill, removeBill, uploadBill, type PickedBill } from '@/lib/bills';
import { showDate } from '@/lib/dates';
import { deleteExpense, getExpense, getMoney } from '@/lib/expenses';
import { compare, formatMoney } from '@/lib/money';
import { useSession } from '@/lib/session';

export default function ExpenseScreen() {
  const { id, expense: expenseId, photo } = useLocalSearchParams<{ id: string; expense: string; photo?: string }>();
  const { households, session } = useSession();
  const household = households?.find((h) => h.id === id);
  const wide = useWindowDimensions().width >= WideLayoutWidth;
  const load = useCallback(async () => {
    const [expense, money] = await Promise.all([getExpense(expenseId), getMoney(id)]);
    return { expense, money, links: await billLinks(expense?.files ?? []) };
  }, [id, expenseId]);
  const { data, error, reload } = useLoader(load);
  const deleting = useAction();

  if (!household || !data) return <Screen>{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;
  const { expense, money, links } = data;
  if (!expense) {
    return (
      <Screen>
        <ThemedText>This expense has been deleted.</ThemedText>
        <Button label="Back to the household" onPress={() => router.dismissTo(`/household/${id}`)} />
      </Screen>
    );
  }

  const me = session?.user.id;
  const canEdit = household.role === 'admin' || expense.createdBy === me;
  const show = (amount: string) => formatMoney(amount, household.currency);
  const nameOf = (person: string) => {
    const found = money.people.find((p) => p.id === person);
    return found?.userId === me ? 'You' : (found?.name ?? 'Someone');
  };
  const addedBy = expense.createdBy ? money.people.find((p) => p.userId === expense.createdBy) : undefined;
  const extras = [
    { label: 'Bill discount', amount: expense.bill_discount, sign: '-' },
    { label: 'Tax', amount: expense.tax, sign: '' },
    { label: 'Tip', amount: expense.tip, sign: '' },
  ].filter((x) => compare(x.amount, '0') !== 0);

  const remove = async () => {
    const ok = await confirm(
      `Delete "${expense.title}"?`,
      'This also deletes its bills and changes balances. It cannot be undone.',
      'Delete',
    );
    if (!ok) return;
    await deleting.run(async () => {
      await deleteExpense(expense.id);
      router.dismissTo(`/household/${id}`);
    });
  };

  const bill = (
    <Card title={show(expense.total)}>
      <ThemedText themeColor="textSecondary">
        {showDate(expense.spent_on)}
        {addedBy ? ` · added by ${addedBy.userId === me ? 'you' : addedBy.name}` : ''}
      </ThemedText>
      {expense.items.map((item, i) => (
        <View key={i}>
          <Line label={item.name} value={show(item.price)} />
          {compare(item.discount, '0') !== 0 ? <Line label="Item discount" value={`-${show(item.discount)}`} /> : null}
          <ThemedText type="small" themeColor="textSecondary">
            {item.people.map(nameOf).join(', ')}
          </ThemedText>
        </View>
      ))}
      {extras.map((x) => (
        <Line key={x.label} label={x.label} value={`${x.sign}${show(x.amount)}`} />
      ))}
      <Line strong label="Total" value={show(expense.total)} />
      {expense.note ? <ThemedText>{expense.note}</ThemedText> : null}
    </Card>
  );
  const who = (
    <>
      <Card title="Paid by">
        {expense.payers.map((p) => (
          <Line
            key={p.person}
            label={`${nameOf(p.person)}${p.account_name ? ` · ${p.account_name}` : ''}`}
            value={show(p.amount)}
          />
        ))}
      </Card>
      <Card title="Split">
        {expense.shares.map((s) => (
          <Line key={s.person} label={nameOf(s.person)} value={show(s.amount)} />
        ))}
      </Card>
    </>
  );
  const buttons = canEdit ? (
    <>
      <ErrorText>{deleting.error}</ErrorText>
      <Button
        kind="secondary"
        label="Edit expense"
        onPress={() => router.push(`/household/${id}/expense/${expense.id}/edit`)}
        disabled={deleting.busy}
      />
      <Button kind="danger" label="Delete expense" onPress={remove} busy={deleting.busy} />
    </>
  ) : null;

  return (
    <Screen onRefresh={reload} narrow={!wide}>
      <Stack.Screen options={{ title: expense.title }} />
      <ErrorText>{error}</ErrorText>
      {photo === 'failed' && expense.files.length === 0 ? (
        <ErrorText>The expense is saved, but its photo could not be attached. You can add it under Bills.</ErrorText>
      ) : null}
      <View style={wide ? styles.columns : styles.stack}>
        <View style={wide ? styles.column : styles.stack}>
          {bill}
          {wide ? buttons : null}
        </View>
        <View style={wide ? styles.column : styles.stack}>
          {who}
          <Bills household={id} expense={expense.id} links={links} canEdit={canEdit} reload={reload} />
        </View>
        {wide ? null : buttons}
      </View>
    </Screen>
  );
}

type BillsProps = {
  household: string;
  expense: string;
  links: { path: string; url: string }[];
  canEdit: boolean;
  reload: () => Promise<void>;
};

function Bills({ household, expense, links, canEdit, reload }: BillsProps) {
  const { run, busy, error } = useAction();
  const attach = (pick: () => Promise<PickedBill | null>) =>
    run(async () => {
      const picked = await pick();
      if (!picked) return;
      await uploadBill(household, expense, picked);
      await reload();
    });
  const remove = async (path: string) => {
    if (!(await confirm('Remove this bill?', 'The file will be deleted. It cannot be undone.', 'Remove'))) return;
    await run(async () => {
      await removeBill(path);
      await reload();
    });
  };

  if (!canEdit && links.length === 0) return null;
  return (
    <Card title="Bills">
      {links.map(({ path, url }, i) => {
        const isPdf = path.endsWith('.pdf');
        return (
          <View key={path} style={styles.file}>
            <Pressable
              role="link"
              accessibilityLabel={`Open bill ${i + 1}`}
              style={styles.preview}
              onPress={() => WebBrowser.openBrowserAsync(url)}>
              {isPdf ? null : <Image source={{ uri: url, cacheKey: path }} style={styles.image} contentFit="cover" />}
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
      {canEdit && Platform.OS !== 'web' ? (
        <Button kind="secondary" label="Take a photo" onPress={() => attach(photographBill)} disabled={busy} />
      ) : null}
      {canEdit ? (
        <Button kind="secondary" label="Attach a photo or PDF" onPress={() => attach(chooseBill)} busy={busy} />
      ) : null}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  column: { flex: 1, gap: Spacing.three },
  file: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  preview: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 48, flexShrink: 1 },
  image: { width: 64, height: 64, borderRadius: 8 },
});
