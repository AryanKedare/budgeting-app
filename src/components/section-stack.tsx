import { router, Stack, type NativeStackHeaderProps } from 'expo-router';
import type { ComponentProps, PropsWithChildren } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { look, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSidebar } from '@/hooks/use-wide';

type Options = Exclude<ComponentProps<typeof Stack.Screen>['options'], ((...args: never[]) => unknown) | undefined>;

/** The header every page shares. iPhone draws its own glass, so it gets no background. */
export function useHeaderOptions(): Options {
  const theme = useTheme();
  const sidebar = useSidebar();
  return {
    headerShadowVisible: false,
    headerTintColor: theme.accent,
    headerTitleStyle: { color: theme.text, ...(look !== 'ios' && { fontSize: 22, fontWeight: look === 'android' ? '400' : '600' }) },
    headerLargeTitleStyle: { color: theme.text },
    headerStyle: Platform.OS === 'ios' ? undefined : { backgroundColor: theme.background },
    headerLeft: sidebar ? () => null : undefined,
    header: sidebar ? (props) => <PageHeading {...props} /> : undefined,
  };
}

/** Beside the sidebar: the page's name and its main button, on the same edges as the page under it. */
function PageHeading({ options, back, navigation }: NativeStackHeaderProps) {
  const theme = useTheme();
  // The sidebar already leads to every section, so only pages inside one need a way back.
  const inside = back && back.title !== 'Home' && navigation.getState().index > 0;
  return (
    <View {...onPage} style={[styles.heading, { backgroundColor: theme.background }]}>
      <View style={styles.headingRow}>
        <View style={styles.headingText}>
          {inside ? (
            <Pressable role="button" accessibilityLabel={`Back to ${back.title}`} onPress={() => navigation.goBack()} style={styles.up}>
              <Icon name="earlier" size={16} color={theme.accent} />
              <ThemedText type="smallBold" themeColor="accent">
                {back.title}
              </ThemedText>
            </Pressable>
          ) : null}
          <ThemedText type="title" role="heading" aria-level={1} numberOfLines={1}>
            {options.title}
          </ThemedText>
        </View>
        {options.headerRight?.({ canGoBack: Boolean(back) })}
      </View>
    </View>
  );
}

/** Keeps room for a scroll bar; see global.css. */
const onPage = Platform.OS === 'web' && { dataSet: { page: 'heading' } };

/** One section, such as a tab of a household: its first page, and whatever opens on top of it. */
export function SectionStack({ children }: PropsWithChildren) {
  return <Stack screenOptions={useHeaderOptions()}>{children}</Stack>;
}

/** For the first page of a tab, whose way back is the home page. */
export function useFirstPageOptions(title: string): Options {
  const theme = useTheme();
  const sidebar = useSidebar();
  return {
    title,
    headerLargeTitleEnabled: true,
    headerLeft: () =>
      sidebar ? null : (
        <Pressable
          role="button"
          accessibilityLabel="Home"
          onPress={() => router.dismissTo('/')}
          style={styles.back}>
          <Icon name="households" color={theme.accent} />
        </Pressable>
      ),
  };
}

const styles = StyleSheet.create({
  heading: { paddingHorizontal: Spacing.five, paddingTop: 28, paddingBottom: Spacing.three, alignItems: 'center' },
  headingRow: { width: '100%', maxWidth: MaxContentWidth, minHeight: 38, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: Spacing.three },
  headingText: { flexShrink: 1, gap: 6 },
  up: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', marginLeft: -4, minHeight: 24 },
  back: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginHorizontal: Platform.OS === 'web' ? 8 : 0 },
});
