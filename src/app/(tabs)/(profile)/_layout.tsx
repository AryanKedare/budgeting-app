import { Stack } from 'expo-router';

import { SectionStack } from '@/components/section-stack';

/** Opening "Change password" from a link still leaves the profile behind it to go back to. */
export const unstable_settings = { anchor: 'profile' };

export default function ProfileLayout() {
  return (
    <SectionStack>
      <Stack.Screen name="profile" options={{ title: 'Your profile', headerLargeTitleEnabled: true }} />
      <Stack.Screen name="change-password" options={{ title: 'Change password' }} />
      <Stack.Screen name="delete-account" options={{ title: 'Delete account' }} />
    </SectionStack>
  );
}
