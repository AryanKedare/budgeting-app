import 'expo-sqlite/localStorage/install';

import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { readEmailLink } from '@/lib/idle';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** False until .env.local is filled in; the app then shows setup help instead of failing. */
export const isConfigured = Boolean(url && key);

/**
 * The link from an email that opened the website, if any. It carries keys to the account, so it is taken
 * out of the address at once: replaced, not just changed, or the browser's history would still have it.
 */
function takeEmailLink() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const link = readEmailLink(window.location.hash);
  if (link) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  return link;
}
export const emailLink = takeEmailLink();

export const supabase = createClient(url || 'http://localhost', key || 'not-configured', {
  auth: {
    storage: localStorage,
    autoRefreshToken: true,
    persistSession: true,
    // The library would sign in anybody who opens any link from an email. See startSession instead.
    detectSessionInUrl: false,
  },
});

/** Ends the sign-in that came with a link, which nobody is going to use. */
export async function dropLinkSession(access: string) {
  await fetch(`${url}/auth/v1/logout?scope=local`, {
    method: 'POST',
    headers: { apikey: key ?? '', authorization: `Bearer ${access}` },
  }).catch(() => {}); // it runs out by itself
}

// Browsers handle this themselves; phones need telling when the app is in front.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
