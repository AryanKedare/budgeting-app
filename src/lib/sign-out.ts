import { AppState, Platform } from 'react-native';

import { idleTooLong } from '@/lib/idle';
import { forgetPhone } from '@/lib/push';
import { dropLinkSession, emailLink, supabase } from '@/lib/supabase';

const isWeb = Platform.OS === 'web';
const stay = 'stay-signed-in';
const lastActive = 'last-active';
const recovery = 'choosing-password';

/** Why somebody is at the sign-in page, so that it can say so. */
export type Ended = 'out' | 'idle' | 'elsewhere' | 'deleted' | 'confirmed' | 'expired';
export type Start = { recovering: boolean; ended?: Ended };

/** Call when somebody signs in. Phones have a lock of their own, so they always stay signed in. */
export function rememberSignIn(staySignedIn: boolean) {
  if (!isWeb) return;
  localStorage.setItem(lastActive, String(Date.now()));
  if (staySignedIn) localStorage.setItem(stay, 'yes');
  else localStorage.removeItem(stay);
}

/** Takes everything about the person off this device, whatever the server or the library made of it. */
function forgetHere() {
  for (const key of Object.keys(localStorage)) if (/^sb-.*-auth-token/.test(key)) localStorage.removeItem(key);
  for (const key of [stay, lastActive, recovery]) localStorage.removeItem(key);
}

async function signOutHere() {
  await forgetPhone();
  // This device only. The library forgets the sign-in first, so this also works without a connection.
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  forgetHere();
}

/** A page loaded afresh has nothing left in memory of whoever was signed in. */
function leave(ended: Ended) {
  if (isWeb) window.location.replace(`/sign-in?ended=${ended}`);
}

export async function signOut(ended: Ended = 'out') {
  await signOutHere();
  leave(ended);
}

/** Every device, for when one is lost or the password got out. Fails when the server cannot be told. */
export async function signOutEverywhere() {
  const { error } = await supabase.auth.signOut({ scope: 'global' });
  if (error) throw error;
  await signOutHere();
  leave('out');
}

export function finishedRecovery() {
  localStorage.removeItem(recovery);
}

/** Run once, before anything is shown: whether the person who was signed in here still is. */
export async function startSession(): Promise<Start> {
  if (emailLink?.kind === 'recovery') {
    // Until a new password is chosen the link only opens that page, also after loading it again.
    localStorage.setItem(recovery, 'yes');
    const { error } = await supabase.auth.setSession({ access_token: emailLink.access, refresh_token: emailLink.refresh });
    if (!error) {
      rememberSignIn(false);
      return { recovering: true };
    }
    localStorage.removeItem(recovery);
    return { recovering: false, ended: 'expired' };
  }
  // Opening the email shows who owns the address. Getting in still takes the password.
  if (emailLink?.kind === 'confirmed') void dropLinkSession(emailLink.access);
  if (!isWeb) return { recovering: false };

  const { data } = await supabase.auth.getSession();
  if (data.session && !localStorage.getItem(stay) && idleTooLong(localStorage.getItem(lastActive), Date.now())) {
    await signOutHere();
    return { recovering: false, ended: 'idle' };
  }
  return { recovering: Boolean(data.session && localStorage.getItem(recovery)), ended: emailLink?.kind };
}

/** Signed out from another device, password changed, or account deleted? Then this device should not carry on. */
async function stillSignedIn() {
  const { error } = await supabase.auth.getUser();
  return !(error && (error.status === 401 || error.status === 403 || error.name === 'AuthSessionMissingError'));
}

/** While somebody is signed in. Returns what stops it. */
export function watchSession() {
  let checked = 0;
  let over = false;
  const end = async (ended: Ended) => {
    if (over) return;
    over = true;
    await signOutHere();
    leave(ended);
  };
  const check = async () => {
    if (Date.now() - checked < 60_000) return;
    checked = Date.now();
    if (!(await stillSignedIn())) await end('elsewhere');
  };
  void check();
  const front = AppState.addEventListener('change', (state) => {
    if (state === 'active') void check();
  });
  if (!isWeb) return () => front.remove();

  const tooLong = () => !localStorage.getItem(stay) && idleTooLong(localStorage.getItem(lastActive), Date.now());
  let noted = 0;
  const active = () => {
    if (over || Date.now() - noted < 10_000) return;
    // A laptop that was asleep: the first touch must not count as having been here all along.
    if (tooLong()) return void end('idle');
    noted = Date.now();
    localStorage.setItem(lastActive, String(noted));
  };
  const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
  for (const e of events) window.addEventListener(e, active, { passive: true, capture: true });
  const timer = setInterval(() => {
    if (tooLong()) void end('idle');
  }, 15_000);
  return () => {
    front.remove();
    clearInterval(timer);
    for (const e of events) window.removeEventListener(e, active, { capture: true });
  };
}
