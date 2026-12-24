import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform, StyleSheet, View } from 'react-native';

import { useHeaderOptions } from '@/components/section-stack';
import { Sidebar } from '@/components/sidebar';
import { mainId, SkipLink } from '@/components/skip-link';
import { StorageNotice } from '@/components/storage-notice';
import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui';
import { Glow } from '@/constants/palette';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { pageColor, useTheme } from '@/hooks/use-theme';
import { useSidebar } from '@/hooks/use-wide';
import { usePush } from '@/lib/push';
import { SessionProvider, useSession } from '@/lib/session';
import { isConfigured } from '@/lib/supabase';

export default function RootLayout() {
  const dark = useColorScheme() === 'dark';
  const base = dark ? DarkTheme : DefaultTheme;
  const theme = useTheme();
  const { accent, border, text } = theme;
  const background = pageColor(theme);
  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: accent, background, card: background, border, text } }}>
      {/* Follows the app, not the phone: a phone set to dark would put white on our light pages. */}
      <StatusBar style={dark ? 'light' : 'dark'} />
      {isConfigured ? (
        <SessionProvider>
          <Navigator />
        </SessionProvider>
      ) : (
        <SetupNeeded />
      )}
    </ThemeProvider>
  );
}

function Navigator() {
  const theme = useTheme();
  const { session, loading, recovering, ended } = useSession();
  usePush(session?.user.id);
  const sidebar = useSidebar();
  const header = useHeaderOptions();
  if (loading) return null;
  const signedIn = Boolean(session);
  const inside = signedIn && !recovering;
  // Somebody who was signed out, or came from an email, needs the sign-in page, which says what happened.
  const outside = ended ? 'sign-in' : 'welcome';
  return (
    <View style={[styles.page, { backgroundColor: theme.background }, backdrop]}>
      {inside && sidebar ? <SkipLink /> : null}
      <View style={styles.row}>
        {inside && sidebar ? <Sidebar /> : null}
        <View role="main" id={mainId} tabIndex={-1} style={styles.main}>
          <Stack screenOptions={{ ...header, headerLeft: inside ? header.headerLeft : undefined }}>
            <Stack.Protected guard={inside} redirectTo={recovering ? 'new-password' : outside}>
              {/* These two have headers of their own. The title is what a way back to them says. */}
              <Stack.Screen name="(tabs)" options={{ title: 'Home', headerShown: false }} />
              <Stack.Screen name="household/new" options={{ title: 'New household' }} />
              <Stack.Screen name="household/new-trip" options={{ title: 'New trip' }} />
              <Stack.Screen name="household/join" options={{ title: 'Join with a code' }} />
              <Stack.Screen name="household/[id]" options={{ headerShown: false }} />
            </Stack.Protected>
            <Stack.Protected guard={recovering} redirectTo={signedIn ? '(tabs)' : outside}>
              <Stack.Screen name="new-password" options={{ title: '' }} />
            </Stack.Protected>
            <Stack.Screen name="legal/[page]" />
            <Stack.Protected guard={!signedIn} redirectTo="(tabs)">
              {/* The public website in a browser, and the first thing a phone shows. */}
              <Stack.Screen name="welcome" options={{ title: 'Household', headerShown: false }} />
              <Stack.Screen name="sign-in" options={{ title: '' }} />
            </Stack.Protected>
          </Stack>
        </View>
      </View>
      <StorageNotice />
    </View>
  );
}

function SetupNeeded() {
  return (
    <Screen>
      <ThemedText type="title" style={styles.setup}>
        Almost there
      </ThemedText>
      <ThemedText>
        The app is not connected to Supabase yet. Copy .env.example to .env.local, fill in the two values, then restart.
        The README has the steps.
      </ThemedText>
    </Screen>
  );
}

/** Browsers only: phones keep the plain page colour of their platform. */
const backdrop = Platform.OS === 'web' && {
  backgroundImage: [
    `radial-gradient(70% 75% at 0% 0%, ${Glow.sky}, transparent)`,
    `radial-gradient(60% 70% at 100% 0%, ${Glow.peach}, transparent)`,
    `radial-gradient(70% 60% at 100% 100%, ${Glow.mint}, transparent)`,
  ].join(', '),
};

const styles = StyleSheet.create({
  page: { flex: 1 },
  row: { flex: 1, flexDirection: 'row' },
  main: { flex: 1 },
  setup: { marginTop: 64 },
});
