import { NativeTabs } from 'expo-router/native-tabs';

import { NativeTabBar } from '@/components/native-tab-bar';
import { isAppAdmin } from '@/lib/admin';
import { useSession } from '@/lib/session';

/** The parts of the app outside a household. main-tabs.web.tsx is the browser's version. */
export function MainTabs() {
  const appAdmin = isAppAdmin(useSession().session);
  return (
    <NativeTabBar>
      <NativeTabs.Trigger name="(home)">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="money">
        <NativeTabs.Trigger.Label>Your money</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'wallet.pass', selected: 'wallet.pass.fill' }} md="account_balance_wallet" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(profile)">
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
      </NativeTabs.Trigger>
      {/* Only for whoever runs the app. */}
      <NativeTabs.Trigger name="admin" hidden={!appAdmin}>
        <NativeTabs.Trigger.Label>Admin</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.badge.key', selected: 'person.badge.key.fill' }} md="admin_panel_settings" />
      </NativeTabs.Trigger>
    </NativeTabBar>
  );
}
