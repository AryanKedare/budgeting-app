import { Platform, useWindowDimensions } from 'react-native';

import { SidebarWidth, WideLayoutWidth } from '@/constants/theme';

/** The web version swaps its tab bar for a sidebar on big screens, which also makes back buttons redundant. */
export const useSidebar = () => useWindowDimensions().width >= WideLayoutWidth && Platform.OS === 'web';

/** Room for two columns, beside the sidebar if there is one. */
export function useWide() {
  const { width } = useWindowDimensions();
  return width - (useSidebar() ? SidebarWidth : 0) >= (Platform.OS === 'web' ? 860 : WideLayoutWidth);
}
