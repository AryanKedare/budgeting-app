import { Redirect, Stack } from 'expo-router';

import { SectionStack } from '@/components/section-stack';
import { isAppAdmin } from '@/lib/admin';
import { useSession } from '@/lib/session';

/** Opening a person from a link still leaves the overview behind it to go back to. */
export const unstable_settings = { anchor: 'index' };

/** For whoever runs the app. */
export default function AdminLayout() {
  const { session } = useSession();
  if (!isAppAdmin(session)) return <Redirect href="/" />;
  return (
    <SectionStack>
      <Stack.Screen name="index" options={{ title: 'Admin', headerLargeTitleEnabled: true }} />
      <Stack.Screen name="[person]" options={{ title: 'Person' }} />
    </SectionStack>
  );
}
