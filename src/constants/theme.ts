import '@/global.css';

import { Platform } from 'react-native';

import type { Palettes } from '@/constants/palette';

/** Whose design language to speak: Apple's on iPhone, Material 3 on Android, and our own in browsers. */
export const look: keyof typeof Palettes = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';

export type ThemeColor = keyof typeof Palettes.web.light;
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

/** Corners. Apple nests round shapes in rounder ones; Material has a fixed scale. */
export const Radius = {
  ios: { field: 12, card: 26, inner: 0, tile: 10, chip: 999, floating: 999, picture: 10, full: 999 },
  android: { field: 4, card: 20, inner: 4, tile: 999, chip: 8, floating: 16, picture: 12, full: 999 },
  web: { field: 14, card: 22, inner: 0, tile: 12, chip: 999, floating: 18, picture: 12, full: 999 },
}[look];

/** From this width up, there is room for a sidebar on the web, or two columns on a tablet. */
export const WideLayoutWidth = 900;
export const SidebarWidth = 264;
export const MaxContentWidth = 1040;
