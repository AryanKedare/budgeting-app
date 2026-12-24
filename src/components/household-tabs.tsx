import { useLocalSearchParams } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';

import { NativeTabBar } from '@/components/native-tab-bar';
import { HouseholdId } from '@/lib/household-id';
import { useSession } from '@/lib/session';
import { isOver } from '@/lib/trips';

/** The parts of a household. household-tabs.web.tsx is the browser's version. */
export function HouseholdTabs() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const household = useSession().households?.find((h) => h.id === id);
  const isTrip = household?.kind === 'trip';
  return (
    <HouseholdId value={id}>
      <NativeTabBar>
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
      </NativeTabBar>
    </HouseholdId>
  );
}
