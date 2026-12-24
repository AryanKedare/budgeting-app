import { NativeTabs } from 'expo-router/native-tabs';
import type { ComponentProps } from 'react';

import { useTheme } from '@/hooks/use-theme';

/** The phone's own tab bar: Liquid Glass on iPhone, Material 3 on Android. */
export function NativeTabBar({ children }: Pick<ComponentProps<typeof NativeTabs>, 'children'>) {
  const theme = useTheme();
  return (
    <NativeTabs
      tintColor={theme.accent}
      // Android only; iPhone's glass takes its colour from what is behind it.
      backgroundColor={theme.card}
      indicatorColor={theme.soft}
      rippleColor={theme.soft}
      labelVisibilityMode="labeled"
      minimizeBehavior="onScrollDown">
      {children}
    </NativeTabs>
  );
}
