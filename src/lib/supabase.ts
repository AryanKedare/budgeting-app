import 'expo-sqlite/localStorage/install';

import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** False until .env.local is filled in; the app then shows setup help instead of failing. */
export const isConfigured = Boolean(url && key);

/**
 * Which link from an email opened the website, if any. Read before the client below clears it from the
 * address: 'recovery' is for choosing a new password, 'expired' is any link that no longer works.
 */
function readEmailLink(): 'recovery' | 'expired' | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const link = new URLSearchParams(window.location.hash.slice(1));
  if (link.has('error_code')) return 'expired';
  return link.has('access_token') && link.get('type') === 'recovery' ? 'recovery' : null;
}
export const emailLink = readEmailLink();

export const supabase = createClient(url || 'http://localhost', key || 'not-configured', {
  auth: {
    storage: localStorage,
    autoRefreshToken: true,
    persistSession: true,
    // On the web, the links in emails (confirm your address, new password) sign the person straight in.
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
