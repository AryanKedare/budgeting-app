import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Linking, Platform } from 'react-native';

import { unwrap } from '@/lib/households';
import { supabase } from '@/lib/supabase';

/**
 * 'ask': can be turned on here. 'blocked': only in the phone's own settings.
 * 'not-set-up': this copy of the app was built without notifications.
 */
export type PushStatus = 'on' | 'ask' | 'blocked' | 'not-set-up' | 'not-a-phone';

// Names the app to Expo's push service. `eas init` writes it into app.json.
const projectId: string | undefined = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
// Expo Go on Android cannot receive them.
const available = Boolean(projectId) && !(Platform.OS === 'android' && isRunningInExpoGo());

/** This phone's address, once the household's database knows it. */
const savedAs = 'push-token';

// Also show them while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

async function register() {
  if (Platform.OS === 'android') {
    // Each kind can be silenced separately in the phone's settings. The database uses these names.
    // eslint-disable-next-line import/namespace -- it is there; the rule cannot follow the package's re-export
    const importance = Notifications.AndroidImportance.HIGH;
    await Notifications.setNotificationChannelAsync('groceries', { name: 'Grocery list', importance });
    await Notifications.setNotificationChannelAsync('bills', { name: 'Bills due', importance });
  }
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId }).catch((e: unknown) => {
    console.warn('No push address for this phone:', e);
    throw new Error('push_failed');
  });
  await unwrap(supabase.rpc('register_device', { token }));
  localStorage.setItem(savedAs, token);
}

export async function pushStatus(): Promise<PushStatus> {
  if (!available) return 'not-set-up';
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  if (granted) return localStorage.getItem(savedAs) ? 'on' : 'ask';
  return canAskAgain ? 'ask' : 'blocked';
}

/** Asks the person, if the phone has not already. */
export async function turnOnPush() {
  const { granted } = await Notifications.requestPermissionsAsync();
  if (granted) await register();
}

export const openPhoneSettings = () => Linking.openSettings();

/** Call before signing out, so that the next person on this phone does not get these messages. */
export async function forgetPhone() {
  const token = localStorage.getItem(savedAs);
  if (!token) return;
  try {
    await unwrap(supabase.rpc('forget_device', { token }));
  } catch {
    // The database cannot be told, so make the address stop working instead.
    await Notifications.unregisterForNotificationsAsync().catch(() => {});
  }
  localStorage.removeItem(savedAs);
}

/** Keeps this phone's address up to date, and opens the right page when a notification is tapped. */
export function usePush(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return;
    const open = ({ notification }: Notifications.NotificationResponse) => {
      const url = notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/household/')) router.push(url as Href);
      Notifications.clearLastNotificationResponse();
    };
    const tapped = Notifications.getLastNotificationResponse(); // the tap that started the app
    if (tapped) open(tapped);
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, [userId]);

  useEffect(() => {
    if (!userId || !available) return;
    // The address can change, for example when the app is installed again.
    Notifications.getPermissionsAsync()
      .then(({ granted }) => (granted ? register() : undefined))
      .catch((e: unknown) => console.warn('Could not refresh this phone’s push address:', e));
  }, [userId]);
}
