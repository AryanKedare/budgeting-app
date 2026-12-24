import { Link, Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';

import { LegalLinks } from '@/components/legal-links';
import { ThemedText } from '@/components/themed-text';
import { Card, ErrorText, Screen } from '@/components/ui';
import { businessKnown, legalDate } from '@/constants/business';
import { legalPage } from '@/constants/legal';
import { showDate } from '@/lib/dates';

/** Privacy, terms, refunds, cookies, deleting data and contact details. Open to everybody. */
export default function Legal() {
  const { page: name } = useLocalSearchParams<{ page: string }>();
  const page = legalPage(name);
  if (!page) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Not found' }} />
        <ThemedText>There is no such page.</ThemedText>
        <LegalLinks />
      </Screen>
    );
  }
  return (
    <Screen>
      <Stack.Screen options={{ title: page.title }} />
      {businessKnown ? null : (
        <ErrorText>This page is a draft: the details of the business behind Household still have to be filled in.</ErrorText>
      )}
      <ThemedText>{page.intro}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">{`Last changed on ${showDate(legalDate)}.`}</ThemedText>
      {page.sections.map((section) => (
        <Card key={section.title} title={section.title}>
          {section.text.map((paragraph) => (
            <ThemedText key={paragraph}>{paragraph}</ThemedText>
          ))}
        </Card>
      ))}
      <Link href="/" dismissTo style={styles.home}>
        <ThemedText type="strong" themeColor="accent">
          Go to Household
        </ThemedText>
      </Link>
      <LegalLinks />
    </Screen>
  );
}

const styles = StyleSheet.create({ home: { alignSelf: 'flex-start', paddingVertical: 12 } });
