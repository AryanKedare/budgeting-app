import 'expo-sqlite/localStorage/install';

import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** False until .env.local is filled in; the app then shows setup help instead of failing. */
export const isConfigured = Boolean(url && key);

export const supabase = createClient(url || 'http://localhost', key || 'not-configured', {
  auth: {
    storage: localStorage,
    autoRefreshToken: true,
    persistSession: true,
    // On the web, the link in the confirmation email signs the person straight in.
    detectSessionInUrl: Platform.OS === 'web',
  },
});

// Browsers handle this themselves; phones need telling when the app is in front.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
