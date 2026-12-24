import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Stage } from '@/components/stage';
import { ThemedText } from '@/components/themed-text';
import { Button, Screen } from '@/components/ui';
import { UpdateCard } from '@/components/update-card';
import { look, NarrowWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** The first thing a phone shows. In a browser it is the public website instead: welcome.web.tsx. */
export default function Welcome() {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.background }]}>
      <Screen centered>
        <UpdateCard prompt />
        <View style={styles.words}>
          <ThemedText role="heading" style={styles.headline}>
            {'Split the bill,\nnot the household.'}
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.lead}>
            See who paid, who had what, and who owes whom, to the cent. By invitation: you need a code from somebody who uses it.
          </ThemedText>
        </View>
        <Stage />
      </Screen>
      {/* Always in reach of a thumb, however far the page is scrolled. */}
      <View style={styles.buttons}>
        <Button label="Get started" onPress={() => router.push('/sign-in?new=yes')} />
        <Button kind={look === 'android' ? 'secondary' : 'plain'} label="I already have an account" onPress={() => router.push('/sign-in')} />
      </View>
    </SafeAreaView>
  );
}

const centred = look === 'ios';

const styles = StyleSheet.create({
  fill: { flex: 1 },
  words: { gap: Spacing.two, paddingTop: Spacing.three },
  // Apple's welcome screens are centred and bold; Material's start at the edge, in a large, lighter type.
  headline: centred
    ? { fontSize: 38, lineHeight: 43, fontWeight: 800, letterSpacing: -0.8, textAlign: 'center' }
    : { fontSize: 36, lineHeight: 44, fontWeight: 500 },
  lead: { textAlign: centred ? 'center' : 'left' },
  buttons: { gap: Spacing.two, paddingHorizontal: Spacing.three, paddingVertical: 12, width: '100%', maxWidth: NarrowWidth, alignSelf: 'center' },
});
