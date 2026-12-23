import { useState, type PropsWithChildren, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Screen({
  children,
  onRefresh,
  narrow = true,
}: PropsWithChildren<{ onRefresh?: () => Promise<void>; narrow?: boolean }>) {
  const theme = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    await onRefresh?.();
    setRefreshing(false);
  };
  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.screen}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={refresh} /> : undefined}>
      <View style={[styles.content, narrow && styles.narrow]}>{children}</View>
    </ScrollView>
  );
}

export function Card({ title, children }: PropsWithChildren<{ title?: string }>) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      {title ? (
        <ThemedText type="subtitle" role="heading">
          {title}
        </ThemedText>
      ) : null}
      {children}
    </View>
  );
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  small?: boolean;
  busy?: boolean;
  disabled?: boolean;
  /** Spoken label, when the visible one needs context, e.g. "Remove Ben". */
  accessibilityLabel?: string;
};

export function Button({ label, onPress, kind = 'primary', small, busy, disabled, accessibilityLabel }: ButtonProps) {
  const theme = useTheme();
  const inactive = Boolean(busy || disabled);
  const color = kind === 'primary' ? theme.onAccent : kind === 'danger' ? theme.danger : theme.text;
  return (
    <Pressable
      role="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        kind === 'primary'
          ? { backgroundColor: theme.accent, borderColor: theme.accent }
          : { borderColor: kind === 'danger' ? theme.danger : theme.border },
        { opacity: inactive ? 0.5 : pressed ? 0.75 : 1 },
      ]}>
      {busy ? <ActivityIndicator color={color} /> : <ThemedText style={[styles.buttonText, { color }]}>{label}</ThemedText>}
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  error,
  style,
  ...input
}: TextInputProps & { label: string; hint?: ReactNode; error?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.textSecondary}
        style={[
          styles.input,
          { color: theme.text, borderColor: error ? theme.danger : theme.border, backgroundColor: theme.background },
          input.editable === false && { color: theme.textSecondary, backgroundColor: theme.backgroundElement },
          style,
        ]}
        {...input}
      />
      <ErrorText>{error}</ErrorText>
      {hint && !error ? (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

export function ErrorText({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <ThemedText role="alert" type="small" themeColor="danger">
      {children}
    </ThemedText>
  );
}

type ChipProps = { label: string; selected: boolean; onPress: () => void; accessibilityLabel?: string; disabled?: boolean };

export function Chip({ label, selected, onPress, accessibilityLabel, disabled }: ChipProps) {
  const theme = useTheme();
  return (
    <Pressable
      role="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      aria-pressed={selected}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.chip,
        { borderColor: selected ? theme.accent : theme.border, opacity: disabled ? 0.5 : 1 },
        selected && { backgroundColor: theme.accent },
      ]}>
      <ThemedText type="smallBold" themeColor={selected ? 'onAccent' : 'text'}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** A labelled row of chips. */
export function ChipRow({ label, children }: PropsWithChildren<{ label: string }>) {
  return (
    <View role="group" aria-label={label} style={styles.field}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

/** Label on the left, value on the right. */
export function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <ThemedText style={[styles.lineLabel, strong && styles.strong]}>{label}</ThemedText>
      <ThemedText style={strong && styles.strong}>{value}</ThemedText>
    </View>
  );
}

export function Badge({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: theme.backgroundSelected }]}>
      <ThemedText type="smallBold">{label}</ThemedText>
    </View>
  );
}

export const Loading = () => <ActivityIndicator style={{ padding: Spacing.five }} />;

const styles = StyleSheet.create({
  screen: { flexGrow: 1, padding: Spacing.three, alignItems: 'center' },
  content: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.three, paddingBottom: Spacing.five },
  narrow: { maxWidth: 480 },
  card: { borderRadius: 16, padding: Spacing.three, gap: Spacing.three },
  button: {
    minHeight: 48,
    paddingHorizontal: Spacing.three,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonSmall: { minHeight: 44, paddingHorizontal: 12 },
  buttonText: { fontWeight: 600 },
  field: { gap: Spacing.one },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { minHeight: 44, minWidth: 56, paddingHorizontal: 14, borderWidth: 1, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.three },
  lineLabel: { flexShrink: 1 },
  strong: { fontWeight: 700 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: Spacing.half },
});
