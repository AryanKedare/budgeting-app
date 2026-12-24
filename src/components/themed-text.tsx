import { Platform, StyleSheet, Text, type TextProps } from 'react-native';

import { FigureFont, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'strong' | 'title' | 'subtitle' | 'figure' | 'small' | 'smallBold';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  return <Text style={[{ color: theme[themeColor ?? 'text'] }, styles[type], style]} {...rest} />;
}

// Apple's body text is 17/22; Material's is 16/24.
const body = Platform.OS === 'ios' ? { fontSize: 17, lineHeight: 22 } : { fontSize: 16, lineHeight: 24 };

const styles = StyleSheet.create({
  default: body,
  strong: { ...body, fontWeight: 600 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: 700, letterSpacing: -0.4 },
  subtitle: { fontSize: 20, lineHeight: 25, fontWeight: 600, letterSpacing: -0.2 },
  figure: { fontFamily: FigureFont, fontSize: 28, lineHeight: 34, fontWeight: 700, letterSpacing: -0.4 },
  small: { fontSize: 14, lineHeight: 20 },
  smallBold: { fontSize: 14, lineHeight: 20, fontWeight: 600 },
});
