/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { Palettes } from '@/constants/palette';
import { look } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

/** What pages and headers are painted with. The website's background is behind all of them; see src/app/_layout.tsx. */
export const pageColor = (theme: { background: string }) => (look === 'web' ? 'transparent' : theme.background);

export function useTheme() {
  const scheme = useColorScheme();
  const theme = scheme === 'dark' ? 'dark' : 'light';

  return Palettes[look][theme];
}
