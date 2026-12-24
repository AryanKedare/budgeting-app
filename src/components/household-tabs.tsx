import { useLocalSearchParams } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';

import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/session';
import { isOver } from '@/lib/trips';

/**
 * The phone's own tab bar: Liquid Glass on iPhone, Material 3 on Android.
 * household-tabs.web.tsx is the browser's version.
 */
export function HouseholdTabs() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const household = useSession().households?.find((h) => h.id === id);
  const isTrip = household?.kind === 'trip';
  return (
    <NativeTabs
      tintColor={theme.accent}
      // Android only; iPhone's glass takes its colour from what is behind it.
      backgroundColor={theme.card}
      indicatorColor={theme.soft}
      rippleColor={theme.soft}
      labelVisibilityMode="labeled"
      minimizeBehavior="onScrollDown">
      <NativeTabs.Trigger name="(expenses)">
        <NativeTabs.Trigger.Label>Expenses</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'list.bullet.rectangle', selected: 'list.bullet.rectangle.fill' }}
          md="receipt_long"
        />
      </NativeTabs.Trigger>
      {/* A trip has no recurring bills, and nothing to shop for once it is over. */}
      <NativeTabs.Trigger name="bills" hidden={isTrip}>
        <NativeTabs.Trigger.Label>Bills</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar" md="event_repeat" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="groceries" hidden={household && isOver(household)}>
        <NativeTabs.Trigger.Label>Groceries</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'cart', selected: 'cart.fill' }} md="shopping_cart" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settle">
        <NativeTabs.Trigger.Label>Settle up</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="arrow.left.arrow.right" md="swap_horiz" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>{isTrip ? 'Trip' : 'Household'}</NativeTabs.Trigger.Label>
        {isTrip ? (
          <NativeTabs.Trigger.Icon sf={{ default: 'suitcase', selected: 'suitcase.fill' }} md="luggage" />
        ) : (
          <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
        )}
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
