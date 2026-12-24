import '@/global.css';

import { Platform } from 'react-native';

import type { Palettes } from '@/constants/palette';

/** Whose design language to speak: Apple's on iPhone, Material 3 on Android, and our own in browsers. */
export const look: keyof typeof Palettes = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';

export type ThemeColor = keyof typeof Palettes.web.light;
export type Theme = Record<ThemeColor, string>;

/** The large figures use Apple's rounded face on iPhone; everything else is the system font. */
export const FigureFont = Platform.select({ ios: 'ui-rounded' });

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Corners. Apple nests round shapes in rounder ones; Material has a fixed scale; browsers get small, even ones. */
export const Radius = {
  ios: { field: 12, card: 26, hero: 26, inner: 0, tile: 10, chip: 999, floating: 999, picture: 10, button: 999, full: 999 },
  android: { field: 16, card: 20, hero: 28, inner: 4, tile: 999, chip: 8, floating: 16, picture: 12, button: 999, full: 999 },
  web: { field: 10, card: 16, hero: 24, inner: 0, tile: 10, chip: 10, floating: 16, picture: 10, button: 10, full: 999 },
}[look];

/** From this width up, there is room for a sidebar on the web, or two columns on a tablet. */
export const WideLayoutWidth = 900;
export const SidebarWidth = 256;
export const MaxContentWidth = 1200;
/** Forms and single lists: wider lines are harder to follow. */
export const NarrowWidth = 680;
