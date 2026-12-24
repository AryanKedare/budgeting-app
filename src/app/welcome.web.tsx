import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FeaturePanels } from '@/components/feature-panels';
import { Art, type ArtName } from '@/components/household-art';
import { Icon } from '@/components/icon';
import { LegalLinks } from '@/components/legal-links';
import { Moving } from '@/components/scroll-motion';
import { Stage } from '@/components/stage';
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
    text: 'Send it to the people you live with. They create their account with it, and are in your household.',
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
          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            By invitation: ask somebody who already uses Household for a code.
          </ThemedText>
        </View>

        <View id="try" tabIndex={-1} {...part}>
          <Stage wide={wide} />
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
              <Moving from={{ x: -40, turn: -14, scale: 0.85 }} style={styles.start}>
                <View style={[styles.tile, wide && styles.tileWide, { backgroundColor: Vivid[tone] }]}>
                  <Art name={art} size={wide ? 132 : 104} />
                </View>
              </Moving>
              {/* The figure is read first, although its tag sits above it. */}
              <View style={[styles.figureFirst, wide && styles.grow]}>
                <ThemedText style={[styles.figure, wide && styles.figureWide]}>{figure}</ThemedText>
                <Moving from={{ x: 60, turn: 16 }} to={{ turn: -4 }} until={0.55} style={styles.tagPlace}>
                  <View style={[styles.tag, { backgroundColor: Vivid[tagTone] }]}>
                    <ThemedText type="smallBold">{tag}</ThemedText>
                  </View>
                </Moving>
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
            <ThemedText style={styles.lead}>Got a code from somebody you live with? Come in.</ThemedText>
            <View style={[styles.buttons, styles.left]}>
              <Button label="Get started" onPress={start} />
            </View>
          </View>
          <Moving from={{ y: 120, turn: 34 }} to={{ turn: wide ? 10 : 4 }} until={0.4} style={[styles.endArt, wide && styles.endArtWide]}>
            <Art name="milk" size={wide ? 300 : 170} />
          </Moving>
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

/** Leaves room for the bar above when jumped to; see global.css. */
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
  start: { alignSelf: 'flex-start' },
  tagPlace: { alignSelf: 'flex-start', marginBottom: -4, zIndex: 1 },
  tag: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  figure: { fontSize: 68, lineHeight: 74, fontWeight: 600, letterSpacing: -3, fontVariant: ['tabular-nums'] },
  figureWide: { fontSize: 124, lineHeight: 128, letterSpacing: -6 },
  factText: { width: 300 },
  end: { borderRadius: 32, padding: 28, gap: 12, overflow: 'hidden' },
  endWide: { borderRadius: 40, flexDirection: 'row', alignItems: 'center', padding: 64 },
  endWords: { gap: 14 },
  endArt: { alignItems: 'flex-end', marginBottom: -48 },
  endArtWide: { marginVertical: -40 },
});
