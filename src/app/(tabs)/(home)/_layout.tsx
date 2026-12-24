import { Stack } from 'expo-router';

import { SectionStack } from '@/components/section-stack';

export default function HomeLayout() {
  return (
    <SectionStack>
      <Stack.Screen name="index" options={{ title: 'Home', headerLargeTitleEnabled: true }} />
    </SectionStack>
  );
}
