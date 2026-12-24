import '@/global.css';

import { Platform } from 'react-native';

import type { Colors } from '@/constants/palette';

export type ThemeColor = keyof typeof Colors.light;
export type Theme = Record<ThemeColor, string>;

/** The large figures use the platform's rounded face where it has one; everything else is the system font. */
export const FigureFont = Platform.select({ ios: 'ui-rounded', web: 'var(--font-rounded)' });

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = { field: 14, card: 22, full: 999 } as const;

/** From this width up, there is room for a sidebar on the web, or two columns on a tablet. */
export const WideLayoutWidth = 900;
export const SidebarWidth = 264;
export const MaxContentWidth = 1040;
