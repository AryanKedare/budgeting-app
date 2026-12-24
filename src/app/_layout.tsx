import { DarkTheme, DefaultTheme, Link, Stack, ThemeProvider } from 'expo-router';
import { Platform, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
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
  const base = useColorScheme() === 'dark' ? DarkTheme : DefaultTheme;
  const theme = useTheme();
  const { accent, border, text } = theme;
  const background = pageColor(theme);
  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: accent, background, card: background, border, text } }}>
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
  const outside = Platform.OS === 'web' && !ended ? 'welcome' : 'sign-in';
  return (
    <View style={[styles.page, { backgroundColor: theme.background }, backdrop]}>
      {inside && sidebar ? <SkipLink /> : null}
      <View style={styles.row}>
        {inside && sidebar ? <Sidebar /> : null}
        <View role="main" id={mainId} tabIndex={-1} style={styles.main}>
          <Stack screenOptions={{ ...header, headerLeft: inside ? header.headerLeft : undefined }}>
            <Stack.Protected guard={inside} redirectTo={recovering ? 'new-password' : outside}>
              <Stack.Screen
                name="index"
                options={{
                  title: 'Home',
                  headerLargeTitleEnabled: true,
                  headerRight: sidebar
                    ? undefined
                    : () => (
                        <Link href="/profile" aria-label="Your profile" style={styles.headerLink}>
                          <Icon name="profile" size={26} color={theme.accent} />
                        </Link>
                      ),
                }}
              />
              <Stack.Screen name="profile" options={{ title: 'Your profile' }} />
              <Stack.Screen name="change-password" options={{ title: 'Change password' }} />
              <Stack.Screen name="delete-account" options={{ title: 'Delete account' }} />
              <Stack.Screen name="household/new" options={{ title: 'New household' }} />
              <Stack.Screen name="household/new-trip" options={{ title: 'New trip' }} />
              <Stack.Screen name="household/join" options={{ title: 'Join with a code' }} />
              {/* These have headers of their own. */}
              <Stack.Screen name="money" options={{ headerShown: false }} />
              <Stack.Screen name="household/[id]" options={{ headerShown: false }} />
            </Stack.Protected>
            <Stack.Protected guard={recovering} redirectTo={signedIn ? 'index' : outside}>
              <Stack.Screen name="new-password" options={{ title: '' }} />
            </Stack.Protected>
            <Stack.Screen name="legal/[page]" />
            {/* The public website; phones go straight to sign-in. */}
            <Stack.Protected guard={!signedIn && Platform.OS === 'web'} redirectTo={signedIn ? 'index' : 'sign-in'}>
              <Stack.Screen name="welcome" options={{ title: 'Household', headerShown: false }} />
            </Stack.Protected>
            <Stack.Protected guard={!signedIn} redirectTo="index">
              <Stack.Screen name="sign-in" options={{ title: '', headerShown: Platform.OS === 'web' }} />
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
  headerLink: { padding: 10 },
  setup: { marginTop: 64 },
});
