import { DarkTheme, DefaultTheme, Link, Stack, ThemeProvider } from 'expo-router';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Sidebar } from '@/components/sidebar';
import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui';
import { WideLayoutWidth } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { SessionProvider, useSession } from '@/lib/session';
import { isConfigured } from '@/lib/supabase';

export default function RootLayout() {
  const dark = useColorScheme() === 'dark';
  return (
    <ThemeProvider value={dark ? DarkTheme : DefaultTheme}>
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
  const { session, loading } = useSession();
  const wide = useWindowDimensions().width >= WideLayoutWidth;
  if (loading) return null;
  const signedIn = Boolean(session);
  return (
    <View style={styles.row}>
      {signedIn && wide ? <Sidebar /> : null}
      <View style={styles.main}>
        {/* Beside the sidebar a back button is redundant. */}
        <Stack screenOptions={{ headerLeft: signedIn && wide ? () => null : undefined }}>
          <Stack.Protected guard={signedIn} redirectTo={Platform.OS === 'web' ? 'welcome' : 'sign-in'}>
            <Stack.Screen
              name="index"
              options={{
                title: 'Your households',
                headerRight: wide
                  ? undefined
                  : () => (
                      <Link href="/profile" style={styles.headerLink}>
                        <ThemedText type="smallBold" themeColor="accent">
                          Profile
                        </ThemedText>
                      </Link>
                    ),
              }}
            />
            <Stack.Screen name="profile" options={{ title: 'Your profile' }} />
            <Stack.Screen name="household/new" options={{ title: 'New household' }} />
            <Stack.Screen name="household/join" options={{ title: 'Join a household' }} />
            <Stack.Screen name="household/[id]/index" options={{ title: 'Household' }} />
            <Stack.Screen name="household/[id]/settings" options={{ title: 'People and settings' }} />
            <Stack.Screen name="household/[id]/add" options={{ title: 'Add expense' }} />
            <Stack.Screen name="household/[id]/settle" options={{ title: 'Settle up' }} />
            <Stack.Screen name="household/[id]/expense/[expense]/index" options={{ title: 'Expense' }} />
            <Stack.Screen name="household/[id]/expense/[expense]/edit" options={{ title: 'Edit expense' }} />
          </Stack.Protected>
          {/* The public website; phones go straight to sign-in. */}
          <Stack.Protected guard={!signedIn && Platform.OS === 'web'} redirectTo={signedIn ? 'index' : 'sign-in'}>
            <Stack.Screen name="welcome" options={{ title: 'Household' }} />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn} redirectTo="index">
            <Stack.Screen name="sign-in" options={{ title: 'Sign in', headerShown: Platform.OS === 'web' }} />
          </Stack.Protected>
        </Stack>
      </View>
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

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row' },
  main: { flex: 1 },
  headerLink: { padding: 12 },
  setup: { marginTop: 64 },
});
