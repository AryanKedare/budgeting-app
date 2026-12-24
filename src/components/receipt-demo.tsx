import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { ShareList } from '@/components/people';
import { ThemedText } from '@/components/themed-text';
import { PeopleColors, textOn } from '@/constants/palette';
import { useTheme } from '@/hooks/use-theme';
import type { Money } from '@/lib/expenses';
import { compare, formatMoney, splitBill } from '@/lib/money';

const names = ['Asha', 'Ben', 'Cara'];
const payer = 'Ben';
const money: Money = {
  people: names.map((name) => ({ id: name, userId: null, name, active: true, balance: '0' })),
  accounts: [],
  currencyLocked: true,
  seats: names,
};
const voucher = '2.00';
const bought = [
  { name: 'Olive oil', price: '8.90', people: names },
  { name: 'Oat milk', price: '2.15', people: ['Cara'] },
  { name: 'Crisps', price: '1.99', people: ['Asha', 'Ben'] },
  { name: 'Shampoo', price: '4.50', people: ['Asha'] },
];
const show = (amount: string) => formatMoney(amount, 'EUR');

/** An example bill that visitors split themselves. The sums are the app's own, to the cent. */
export function ReceiptDemo() {
  const theme = useTheme();
  const [items, setItems] = useState(bought);
  const [refused, setRefused] = useState(false);
  const split = splitBill(
    { items: items.map((i) => ({ ...i, discount: '0' })), billDiscount: voucher, tax: '0', tip: '0' },
    'EUR',
    [payer],
  );
  const amountOf = (person: string) => split.shares.find((s) => s.person === person)?.amount ?? '0';
  const debts = names.filter((n) => n !== payer && compare(amountOf(n), '0') > 0).map((n) => `${n} owes ${payer} ${show(amountOf(n))}`);

  const toggle = (index: number, person: string) => {
    const { people } = items[index];
    const next = people.includes(person) ? people.filter((p) => p !== person) : names.filter((n) => n === person || people.includes(n));
    setRefused(next.length === 0);
    if (next.length > 0) setItems(items.map((item, i) => (i === index ? { ...item, people: next } : item)));
  };

  return (
    <View role="group" aria-label="Try it: split an example bill">
      <View aria-hidden style={[styles.slot, { backgroundColor: theme.hero }]} />
      <View {...printed} style={styles.shadow}>
        <View {...paper} style={[styles.paper, { backgroundColor: theme.card }]}>
          <View style={styles.top}>
            <ThemedText type="subtitle">Who had what?</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Try it: tap the initials.
            </ThemedText>
          </View>
          <View>
            {items.map((item, index) => (
              <View key={item.name} style={styles.line}>
                <ThemedText style={[styles.print, styles.grow]}>{item.name}</ThemedText>
                <View style={styles.people}>
                  {names.map((person, seat) => {
                    const on = item.people.includes(person);
                    const color = PeopleColors.light[seat];
                    return (
                      <Pressable
                        key={person}
                        role="button"
                        aria-pressed={on}
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={`${person} had ${item.name}`}
                        onPress={() => toggle(index, person)}
                        style={styles.touch}>
                        <View style={[styles.initial, on ? { backgroundColor: color, borderColor: color } : { borderColor: theme.outline, borderStyle: 'dashed' }]}>
                          <ThemedText type="smallBold" style={{ color: on ? textOn(color) : theme.textSecondary }}>
                            {person[0]}
                          </ThemedText>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
                <ThemedText style={[styles.print, styles.price]}>{item.price}</ThemedText>
              </View>
            ))}
          </View>
          <View style={[styles.sums, { borderColor: theme.outline }]}>
            <View style={styles.sum}>
              <ThemedText style={styles.print}>Voucher</ThemedText>
              <ThemedText style={styles.print}>{`-${voucher}`}</ThemedText>
            </View>
            <View style={styles.sum}>
              <ThemedText style={[styles.print, styles.total]}>Total</ThemedText>
              <ThemedText style={[styles.print, styles.total]}>{show(split.total)}</ThemedText>
            </View>
          </View>
          <ShareList money={money} shares={names.map((person) => ({ person, amount: amountOf(person) }))} nameOf={(n) => n} show={show} />
          <ThemedText role="status" type="small" themeColor="textSecondary" style={styles.result}>
            {refused
              ? 'Somebody has to have it. Add another person first.'
              : `${payer} paid. ${debts.length > 0 ? `${debts.join(', and ')}.` : 'Nobody owes anything.'}`}
          </ThemedText>
        </View>
      </View>
    </View>
  );
}

/** Styled in global.css: in a browser it comes out of the slot, and ends in a torn edge. */
const printed = { dataSet: { receipt: 'printed' } };
const paper = { dataSet: { receipt: 'paper' } };

const styles = StyleSheet.create({
  // Over the paper, which comes out from behind it.
  slot: { height: 12, borderRadius: 6, zIndex: 1 },
  shadow: { marginHorizontal: 14, marginTop: -6 },
  paper: { paddingHorizontal: 22, paddingTop: 24, paddingBottom: 28, gap: 14 },
  top: { gap: 2 },
  line: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  grow: { flex: 1 },
  print: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' }), fontSize: 14 },
  price: { width: 48, textAlign: 'right' },
  people: { flexDirection: 'row' },
  touch: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  initial: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  sums: { borderTopWidth: 1, borderBottomWidth: 1, borderStyle: 'dashed', paddingVertical: 12, gap: 4 },
  sum: { flexDirection: 'row', justifyContent: 'space-between' },
  total: { fontSize: 18, lineHeight: 26, fontWeight: 700 },
  result: { minHeight: 38 },
});
