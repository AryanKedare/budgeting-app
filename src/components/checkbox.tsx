import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { useRipple } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  /** What is agreed to. Also the spoken label. */
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The visible text, which may contain links. */
  children: ReactNode;
};

/** For agreeing to something. It should always start out empty. */
export function Checkbox({ label, checked, onChange, children }: Props) {
  const theme = useTheme();
  const ripple = useRipple();
  const toggle = () => onChange(!checked);
  // Browsers tick a box with the space bar; react-native-web only does that for buttons.
  const keys: object | null = Platform.OS !== 'web' ? null : {
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key !== ' ') return;
      e.preventDefault();
      toggle();
    },
  };
  return (
    <View style={styles.row}>
      <Pressable
        role="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked }}
        aria-checked={checked}
        onPress={toggle}
        android_ripple={ripple}
        style={styles.touch}
        {...keys}>
        <View
          style={[styles.box, { borderColor: checked ? theme.accent : theme.outline, backgroundColor: checked ? theme.accent : 'transparent' }]}>
          {checked ? <Icon name="check" size={18} color={theme.onAccent} /> : null}
        </View>
      </Pressable>
      <View style={styles.text}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  touch: { width: 44, height: 44, marginLeft: -10, alignItems: 'center', justifyContent: 'center', borderRadius: 22, overflow: 'hidden' },
  box: { minWidth: 24, minHeight: 24, borderWidth: 2, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
});
