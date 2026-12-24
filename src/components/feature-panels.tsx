import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';

import { Art, type ArtName } from '@/components/household-art';
import { Icon, type IconName } from '@/components/icon';
import { Moving } from '@/components/scroll-motion';
import { SplitLegend } from '@/components/spending-charts';
import { ThemedText } from '@/components/themed-text';
import { IconTile } from '@/components/ui';
import { PeopleColors, textOn, Vivid } from '@/constants/palette';
import { useTheme } from '@/hooks/use-theme';
import { useSidebar } from '@/hooks/use-wide';

type PanelProps = PropsWithChildren<{ tone: keyof typeof Vivid; title: string; text: string; wide?: boolean; art?: ArtName }>;

/** One thing the app does: said in words, and shown in a small picture of it that screen readers skip. */
function Panel({ tone, title, text, wide, art, children }: PanelProps) {
  const beside = useSidebar(); // the same width that makes room for a sidebar makes room for pairs
  return (
    // The narrower of a pair comes from further down, so that the two do not move as one.
    <Moving from={{ y: wide ? 70 : 150, turn: wide ? -2 : 3, scale: 0.95 }} style={[beside && styles.beside, beside && wide && styles.wide]}>
      <View style={[styles.panel, { backgroundColor: Vivid[tone] }]}>
        <View style={styles.top}>
          <View style={styles.words}>
            <ThemedText role="heading" aria-level={3} style={styles.title}>
              {title}
            </ThemedText>
            <ThemedText style={styles.text}>{text}</ThemedText>
          </View>
          {art ? <Art name={art} size={72} /> : null}
        </View>
        <View aria-hidden style={styles.picture}>
          {children}
        </View>
      </View>
    </Moving>
  );
}

function Paper({ children }: PropsWithChildren) {
  return <View style={[styles.paper, { backgroundColor: useTheme().card }]}>{children}</View>;
}

function Line({ icon, title, note, value }: { icon: IconName; title: string; note: string; value?: string }) {
  return (
    <View style={styles.line}>
      <IconTile name={icon} />
      <View style={styles.grow}>
        <ThemedText type="strong">{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {note}
        </ThemedText>
      </View>
      {value ? <ThemedText type="strong">{value}</ThemedText> : null}
    </View>
  );
}

const list = [
  { name: 'Milk', note: 'Ben added it', done: true },
  { name: 'Washing-up liquid', note: 'Cara added it', done: false },
  { name: 'Bread', note: 'Asha added it', done: false },
];

function Groceries() {
  const theme = useTheme();
  return (
    <Panel
      wide
      art="loaf"
      tone="mint"
      title="One list, and everybody adds to it"
      text="Write down what has run out. Phones with notifications on hear about it straight away, or at a time you choose.">
      <Paper>
        {list.map(({ name, note, done }) => (
          <View key={name} style={styles.line}>
            <View style={[styles.tick, { borderColor: done ? theme.accent : theme.outline, backgroundColor: done ? theme.accent : 'transparent' }]}>
              {done ? <Icon name="check" size={16} color={theme.onAccent} /> : null}
            </View>
            <View style={styles.grow}>
              <ThemedText type="strong" themeColor={done ? 'textSecondary' : 'text'} style={done && styles.done}>
                {name}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {note}
              </ThemedText>
            </View>
          </View>
        ))}
      </Paper>
      <View style={[styles.bubble, { backgroundColor: theme.accent }]}>
        <Icon name="notifications" size={18} color={theme.onAccent} />
        <ThemedText type="smallBold" themeColor="onAccent">
          Tell everybody at 09:00
        </ThemedText>
      </View>
    </Panel>
  );
}

const rice = [
  { shop: 'Market hall', price: '€2.25', width: '90%', cheapest: true },
  { shop: 'Corner shop', price: '€2.50', width: '100%', cheapest: false },
] as const;

function Prices() {
  const theme = useTheme();
  return (
    <Panel tone="sun" art="milk" title="Know which shop is cheaper" text="Keep what each shop charges and compare it by the kilo.">
      <Paper>
        <ThemedText type="strong">Basmati rice, 1 kg</ThemedText>
        {rice.map(({ shop, price, width, cheapest }) => (
          <View key={shop} style={styles.price}>
            <View style={styles.between}>
              <ThemedText>{shop}</ThemedText>
              <ThemedText type="strong">{price}</ThemedText>
            </View>
            <View style={[styles.bar, { width, backgroundColor: cheapest ? theme.shared : theme.border }]} />
          </View>
        ))}
      </Paper>
    </Panel>
  );
}

const printedItems = [
  ['2 x Eggs', '5.80'],
  ['Tomatoes', '3.12'],
  ['Butter', '2.79'],
];

function Scan() {
  const corner = { borderColor: useTheme().accent };
  return (
    <Panel tone="sky" title="Photograph it instead of typing" text="Take a picture of the bill, then check the items it found.">
      <View style={styles.finder}>
        <View style={[styles.corner, styles.topLeft, corner]} />
        <View style={[styles.corner, styles.topRight, corner]} />
        <View style={[styles.corner, styles.bottomLeft, corner]} />
        <View style={[styles.corner, styles.bottomRight, corner]} />
        <Paper>
          {printedItems.map(([name, price]) => (
            <View key={name} style={styles.between}>
              <ThemedText style={styles.print}>{name}</ThemedText>
              <ThemedText style={styles.print}>{price}</ThemedText>
            </View>
          ))}
        </Paper>
      </View>
    </Panel>
  );
}

/** Heights of the example bars. */
const months = [
  { month: 'Jul', own: 74, shared: 26 },
  { month: 'Aug', own: 28, shared: 14 },
  { month: 'Sept', own: 48, shared: 9 },
  { month: 'Oct', own: 38, shared: 34 },
  { month: 'Nov', own: 44, shared: 30 },
  { month: 'Dec', own: 62, shared: 48 },
];

function Budget() {
  const theme = useTheme();
  return (
    <Panel
      wide
      tone="lilac"
      title="Your own month, all in one place"
      text="Add private expenses that the others don't see. Your part of every shared bill is already counted.">
      <Paper>
        <View style={styles.chart}>
          {months.map(({ month, own, shared }) => (
            <View key={month} style={styles.month}>
              <View style={[styles.stack, styles.stackTop, { height: shared, backgroundColor: theme.shared }]} />
              <View style={[styles.stack, { height: own, backgroundColor: theme.own }]} />
              <ThemedText type="caption" themeColor="textSecondary" style={styles.center}>
                {month}
              </ThemedText>
            </View>
          ))}
        </View>
        <SplitLegend />
      </Paper>
    </Panel>
  );
}

function Bills() {
  return (
    <Panel wide tone="coral" art="bulb" title="Add the rent once" text="It comes back every month with the form filled in. You only confirm what was paid.">
      <Paper>
        <Line icon="wifi" title="Wi-Fi" note="Due today" value="€34.99" />
        <Line icon="electricity" title="Electricity" note="Due in 3 days" value="Varies" />
        <Line icon="rent" title="Rent" note="Due in 8 days" value="€1,450.00" />
      </Paper>
    </Panel>
  );
}

function Trip() {
  const theme = useTheme();
  return (
    <Panel tone="stage" art="suitcase" title="A separate space for trips" text="Split it with whoever comes along. It closes after the last day.">
      <Paper>
        <Line icon="travel" title="Lisbon" note="5 days left" />
        <View style={[styles.stub, { borderColor: theme.outline }]}>
          <View style={styles.faces}>
            {['A', 'B', 'D', 'E'].map((letter, seat) => (
              <View key={letter} style={[styles.face, { backgroundColor: PeopleColors.light[seat], borderColor: theme.card }]}>
                <ThemedText type="smallBold" style={{ color: textOn(PeopleColors.light[seat]) }}>
                  {letter}
                </ThemedText>
              </View>
            ))}
          </View>
          <ThemedText type="strong">€719.08</ThemedText>
        </View>
      </Paper>
    </Panel>
  );
}

/** What the app does: pairs of different widths on a big screen, one below the other on a small one. */
export function FeaturePanels() {
  const row = useSidebar() ? styles.row : styles.column;
  return (
    <View style={styles.column}>
      <View style={row}>
        <Groceries />
        <Prices />
      </View>
      <View style={row}>
        <Scan />
        <Budget />
      </View>
      <View style={row}>
        <Bills />
        <Trip />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: 20 },
  row: { flexDirection: 'row', gap: 20 },
  panel: { flexGrow: 1, borderRadius: 32, padding: 28, gap: 28 },
  beside: { flexGrow: 2, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  wide: { flexGrow: 3 },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  words: { gap: 8, maxWidth: 460, flexShrink: 1 },
  title: { fontSize: 26, lineHeight: 31, fontWeight: 700, letterSpacing: -0.6 },
  text: { fontSize: 16, lineHeight: 24 },
  picture: { marginTop: 'auto' },
  paper: { borderRadius: 16, padding: 18, gap: 14 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1 },
  center: { textAlign: 'center' },
  between: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  tick: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  done: { textDecorationLine: 'line-through' },
  bubble: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-end', borderRadius: 14, borderBottomRightRadius: 4, paddingHorizontal: 14, paddingVertical: 10, marginTop: -18, marginRight: 14 },
  price: { gap: 6 },
  bar: { height: 10, borderRadius: 5 },
  finder: { padding: 14 },
  corner: { position: 'absolute', width: 26, height: 26 },
  topLeft: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 10 },
  topRight: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 10 },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 10 },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 10 },
  print: { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 14 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', gap: 10, height: 140 },
  month: { flex: 1, maxWidth: 44, gap: 2 },
  stack: { borderRadius: 2 },
  stackTop: { borderTopLeftRadius: 5, borderTopRightRadius: 5 },
  stub: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderStyle: 'dashed', paddingTop: 14 },
  faces: { flexDirection: 'row' },
  face: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, marginRight: -8, alignItems: 'center', justifyContent: 'center' },
});
