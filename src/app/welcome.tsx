import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FeaturePanels } from '@/components/feature-panels';
import { Art, type ArtName } from '@/components/household-art';
import { Icon } from '@/components/icon';
import { LegalLinks } from '@/components/legal-links';
import { ReceiptDemo } from '@/components/receipt-demo';
import { ThemedText } from '@/components/themed-text';
import { Button, Screen } from '@/components/ui';
import { Vivid } from '@/constants/palette';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSidebar } from '@/hooks/use-wide';

const signIn = () => router.push('/sign-in');
const start = () => router.push('/sign-in?new=yes');

const parts = [
  { id: 'try', label: 'Split a bill' },
  { id: 'features', label: 'What it does' },
  { id: 'details', label: 'Good to know' },
];

/** Scrolls to a part of the page and carries on from there with the keyboard too. */
function goTo(id: string) {
  const part = document.getElementById(id);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  part?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
  part?.focus({ preventScroll: true });
}

const facts = [
  {
    art: 'coin',
    tone: 'lilac',
    tag: 'lost on the way',
    tagTone: 'coral',
    figure: '0 cents',
    text: 'Amounts are never rounded. When a total does not divide evenly, the app says who pays the last cent.',
  },
  {
    art: 'house',
    tone: 'mint',
    tag: 'brings everybody in',
    tagTone: 'sun',
    figure: '1 code',
    text: 'Create your household, send the code to the people you live with, and they join with it.',
  },
  {
    art: 'milk',
    tone: 'coral',
    tag: 'or whenever you like',
    tagTone: 'sky',
    figure: '09:00',
    text: 'Fill the shopping list at night. Phones with notifications on hear about it in the morning.',
  },
] as const;

/** Around the receipt on a big screen. */
const around: { name: ArtName; size: number; turn: string; at: object }[] = [
  { name: 'milk', size: 190, turn: '-10deg', at: { left: '6%', top: '7%' } },
  { name: 'key', size: 130, turn: '14deg', at: { left: '20%', top: '43%' } },
  { name: 'pizza', size: 190, turn: '-16deg', at: { left: '4%', bottom: '6%' } },
  { name: 'house', size: 200, turn: '7deg', at: { right: '5%', top: '6%' } },
  { name: 'coin', size: 120, turn: '-8deg', at: { right: '21%', top: '45%' } },
  { name: 'suitcase', size: 190, turn: '10deg', at: { right: '5%', bottom: '6%' } },
];

/** The public website: what visitors see in a browser before signing in. */
export default function Welcome() {
  const theme = useTheme();
  const wide = useSidebar(); // the same width that makes room for a sidebar
  return (
    <View style={[styles.fill, { backgroundColor: theme.card }]}>
      <Screen centered narrow={false}>
        <View role="navigation" aria-label="Main" style={[styles.bar, { backgroundColor: theme.card }]}>
          <View style={styles.brand}>
            <View style={[styles.mark, { backgroundColor: theme.hero }]}>
              <Icon name="home" size={20} color={theme.onHero} />
            </View>
            <ThemedText type="subtitle">Household</ThemedText>
          </View>
          {wide ? (
            <View style={[styles.links, { backgroundColor: theme.background }]}>
              {parts.map(({ id, label }) => (
                <Pressable key={id} role="button" onPress={() => goTo(id)} style={styles.link}>
                  <ThemedText type="smallBold">{label}</ThemedText>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={styles.enter}>
            <Button small kind={wide ? 'plain' : 'secondary'} label="Sign in" onPress={signIn} />
            {wide ? <Button small label="Get started" onPress={start} /> : null}
          </View>
        </View>

        <View style={[styles.hero, wide && styles.heroWide]}>
          <ThemedText role="heading" aria-level={1} style={[styles.headline, wide && styles.headlineWide]}>
            {'Split the bill,\nnot the household.'}
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={[styles.lead, styles.center]}>
            Groceries, rent, dinners out: see who paid, who had what, and who owes whom, to the cent.
          </ThemedText>
          <View style={styles.buttons}>
            <Button label="Get started" onPress={start} />
            <Button kind="secondary" label="Try it first" onPress={() => goTo('try')} />
          </View>
        </View>

        <View id="try" tabIndex={-1} {...part}>
          <View aria-hidden {...sheet('back')} style={[styles.sheet, { backgroundColor: Vivid.sun }]} />
          <View aria-hidden {...sheet('middle')} style={[styles.sheet, { backgroundColor: Vivid.coral }]} />
          <View {...sheet('front')} style={[styles.stage, wide && styles.stageWide, { backgroundColor: Vivid.stage }]}>
            {wide ? (
              around.map(({ name, size, turn, at }) => (
                <View key={name} aria-hidden style={[styles.thing, at, { transform: [{ rotate: turn }] }]}>
                  <Art name={name} size={size} />
                </View>
              ))
            ) : (
              <View aria-hidden style={styles.shelf}>
                <Art name="milk" size={92} />
                <Art name="pizza" size={92} />
                <Art name="house" size={92} />
              </View>
            )}
            <View style={wide ? styles.receipt : styles.receiptSmall}>
              <ReceiptDemo />
            </View>
          </View>
        </View>

        <View id="features" tabIndex={-1} {...part} style={[styles.part, wide && styles.partWide]}>
          <ThemedText role="heading" aria-level={2} style={[styles.statement, wide && styles.statementWide]}>
            One home for the <Drawn name="loaf" word="shopping," wide={wide} /> the <Drawn name="key" word="rent" wide={wide} /> and
            the <Drawn name="suitcase" word="trips" wide={wide} />
          </ThemedText>
          <FeaturePanels />
        </View>

        <View id="details" tabIndex={-1} {...part}>
          {facts.map(({ art, tone, tag, tagTone, figure, text }, index) => (
            <View key={figure} style={[styles.fact, wide && styles.factWide, index > 0 && { borderTopWidth: 1, borderColor: theme.border }]}>
              <View aria-hidden style={[styles.tile, wide && styles.tileWide, { backgroundColor: Vivid[tone] }]}>
                <Art name={art} size={wide ? 132 : 104} />
              </View>
              {/* The figure is read first, although its tag sits above it. */}
              <View style={[styles.figureFirst, wide && styles.grow]}>
                <ThemedText style={[styles.figure, wide && styles.figureWide]}>{figure}</ThemedText>
                <View style={[styles.tag, { backgroundColor: Vivid[tagTone] }]}>
                  <ThemedText type="smallBold">{tag}</ThemedText>
                </View>
              </View>
              <ThemedText themeColor="textSecondary" style={[styles.lead, wide && styles.factText]}>
                {text}
              </ThemedText>
            </View>
          ))}
        </View>

        <View style={[styles.end, wide && styles.endWide, { backgroundColor: Vivid.sun }]}>
          <View style={[styles.endWords, wide && styles.grow]}>
            <ThemedText role="heading" aria-level={2} style={[styles.statement, wide && styles.statementWide, styles.left]}>
              So who paid for the milk?
            </ThemedText>
            <ThemedText style={styles.lead}>Start a household and send the others a code.</ThemedText>
            <View style={[styles.buttons, styles.left]}>
              <Button label="Get started" onPress={start} />
            </View>
          </View>
          <View aria-hidden style={[styles.endArt, wide && styles.endArtWide]}>
            <Art name="milk" size={wide ? 300 : 170} />
          </View>
        </View>
        <LegalLinks />
      </Screen>
    </View>
  );
}

/** A word of a heading with a drawing in front, which stay on one line together. */
function Drawn({ name, word, wide }: { name: ArtName; word: string; wide: boolean }) {
  return (
    <Text style={styles.together}>
      <View aria-hidden style={styles.inline}>
        <Art name={name} size={wide ? 64 : 40} />
      </View>{' '}
      {word}
    </Text>
  );
}

/** Styled in global.css: the coloured sheets lie at an angle, and the front one straightens as it scrolls into view. */
const sheet = (name: 'back' | 'middle' | 'front') => ({ dataSet: { sheet: name } });
const part = { dataSet: { part: '' } };

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1 },
  center: { textAlign: 'center' },
  left: { textAlign: 'left', justifyContent: 'flex-start', alignSelf: 'flex-start' },
  // Stays at the top while the page scrolls. Only browsers know "sticky".
  bar: { position: 'sticky' as never, top: 0, zIndex: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 12, marginTop: -Spacing.three },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, flexGrow: 1, flexBasis: 0 },
  mark: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  links: { flexDirection: 'row', borderRadius: 12, padding: 4 },
  link: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 9 },
  enter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 4, flexGrow: 1, flexBasis: 0 },
  hero: { alignItems: 'center', gap: 20, paddingTop: Spacing.four, paddingBottom: Spacing.four },
  heroWide: { gap: 24, paddingTop: 48, paddingBottom: 48 },
  headline: { fontSize: 42, lineHeight: 45, fontWeight: 700, letterSpacing: -1.5, textAlign: 'center' },
  headlineWide: { fontSize: 92, lineHeight: 94, letterSpacing: -4 },
  lead: { fontSize: 19, lineHeight: 28, maxWidth: 560 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, paddingTop: Spacing.two },
  sheet: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: 40 },
  stage: { borderRadius: 32, paddingVertical: 28, alignItems: 'center', gap: 16 },
  stageWide: { borderRadius: 40, paddingVertical: 64 },
  thing: { position: 'absolute' },
  shelf: { flexDirection: 'row', gap: 12 },
  receipt: { width: 420 },
  receiptSmall: { width: '100%', maxWidth: 420, paddingHorizontal: 12 },
  part: { gap: 36, paddingTop: 56 },
  partWide: { gap: 56, paddingTop: 128 },
  statement: { fontSize: 34, lineHeight: 44, fontWeight: 700, letterSpacing: -1, textAlign: 'center' },
  statementWide: { fontSize: 60, lineHeight: 74, letterSpacing: -2.2, alignSelf: 'center', maxWidth: 940 },
  together: { whiteSpace: 'nowrap' } as object,
  inline: { verticalAlign: 'middle', transform: [{ rotate: '-8deg' }] } as object,
  fact: { gap: 20, paddingVertical: 36 },
  factWide: { flexDirection: 'row', alignItems: 'center', gap: 48, paddingVertical: 44 },
  tile: { alignSelf: 'flex-start', borderRadius: 24, padding: 18 },
  tileWide: { alignSelf: 'center', paddingHorizontal: 42 },
  figureFirst: { flexDirection: 'column-reverse' },
  tag: { alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, marginBottom: -4, transform: [{ rotate: '-4deg' }], zIndex: 1 },
  figure: { fontSize: 68, lineHeight: 74, fontWeight: 600, letterSpacing: -3, fontVariant: ['tabular-nums'] },
  figureWide: { fontSize: 124, lineHeight: 128, letterSpacing: -6 },
  factText: { width: 300 },
  end: { borderRadius: 32, padding: 28, gap: 12, overflow: 'hidden' },
  endWide: { borderRadius: 40, flexDirection: 'row', alignItems: 'center', padding: 64 },
  endWords: { gap: 14 },
  endArt: { alignItems: 'flex-end', marginBottom: -48 },
  endArtWide: { marginVertical: -40, transform: [{ rotate: '10deg' }] },
});
