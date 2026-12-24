import { StyleSheet, Text, type TextProps } from 'react-native';

import { FigureFont, look, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'strong' | 'title' | 'subtitle' | 'section' | 'figure' | 'small' | 'smallBold' | 'caption';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  return <Text style={[{ color: theme[themeColor ?? 'text'] }, styles[type], style]} {...rest} />;
}

const bold = { fontWeight: 600 } as const;
const medium = { fontWeight: 500 } as const;

/** Apple's text styles, Material's type scale, and our own mix of the two for browsers. */
const styles = {
  ios: StyleSheet.create({
    default: { fontSize: 17, lineHeight: 22 },
    strong: { fontSize: 17, lineHeight: 22, ...bold },
    title: { fontSize: 28, lineHeight: 34, fontWeight: 700 },
    subtitle: { fontSize: 20, lineHeight: 25, ...bold },
    section: { fontSize: 17, lineHeight: 22, ...bold },
    figure: { fontFamily: FigureFont, fontSize: 34, lineHeight: 41, fontWeight: 700 },
    small: { fontSize: 15, lineHeight: 20 },
    smallBold: { fontSize: 15, lineHeight: 20, ...bold },
    caption: { fontSize: 12, lineHeight: 16 },
  }),
  android: StyleSheet.create({
    default: { fontSize: 16, lineHeight: 24 },
    strong: { fontSize: 16, lineHeight: 24, ...medium },
    title: { fontSize: 28, lineHeight: 36 },
    subtitle: { fontSize: 22, lineHeight: 28 },
    section: { fontSize: 14, lineHeight: 20, ...medium },
    figure: { fontSize: 36, lineHeight: 44, ...medium },
    small: { fontSize: 14, lineHeight: 20 },
    smallBold: { fontSize: 14, lineHeight: 20, ...medium },
    caption: { fontSize: 12, lineHeight: 16 },
  }),
  web: StyleSheet.create({
    default: { fontSize: 15, lineHeight: 22 },
    strong: { fontSize: 15, lineHeight: 22, ...bold },
    title: { fontSize: 24, lineHeight: 30, fontWeight: 700, letterSpacing: -0.4 },
    subtitle: { fontSize: 18, lineHeight: 24, ...bold, letterSpacing: -0.2 },
    section: { fontSize: 16, lineHeight: 22, ...bold, letterSpacing: -0.1 },
    figure: { fontSize: 36, lineHeight: 44, fontWeight: 700, letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
    small: { fontSize: 13, lineHeight: 19 },
    smallBold: { fontSize: 13, lineHeight: 19, ...bold },
    caption: { fontSize: 12, lineHeight: 16 },
  }),
}[look];
