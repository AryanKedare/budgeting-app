import { router, Stack } from 'expo-router';
import type { ComponentProps, PropsWithChildren } from 'react';
import { Platform, Pressable, StyleSheet } from 'react-native';

import { Icon } from '@/components/icon';
import { look } from '@/constants/theme';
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
  };
}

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
  back: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginHorizontal: Platform.OS === 'web' ? 8 : 0 },
});
