import { Link, Stack, type Href } from 'expo-router';
import { Children, Fragment, useState, type PropsWithChildren, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type PressableStateCallbackType,
  type TextInputProps,
} from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSidebar, useWide } from '@/hooks/use-wide';

/** Pressed everywhere, and hovered with a mouse on the web. */
const feedback = (state: PressableStateCallbackType) =>
  state.pressed ? 0.7 : (state as { hovered?: boolean }).hovered ? 0.88 : 1;

export type ScreenAction = { label: string; icon: IconName; onPress: () => void };

type ScreenProps = PropsWithChildren<{
  onRefresh?: () => Promise<void>;
  narrow?: boolean;
  /** Beside the sidebar, pages line up with their title on the left unless this is set. */
  centered?: boolean;
  /** The one main thing to do here. It sits where each platform's people look for it. */
  action?: ScreenAction;
}>;

export function Screen({ children, onRefresh, narrow = true, centered, action }: ScreenProps) {
  const theme = useTheme();
  const left = useSidebar() && !centered;
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    await onRefresh?.();
    setRefreshing(false);
  };
  return (
    <>
      {/* First, so that native headers and tab bars can react to its scrolling. */}
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={[styles.screen, left && styles.left]}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={refresh} /> : undefined}>
        <View style={[styles.content, narrow && styles.narrow, action && styles.aboveAction]}>{children}</View>
      </ScrollView>
      {action ? <MainAction {...action} /> : null}
    </>
  );
}

/** In the header on iPhone and big screens; a floating button on Android and phone browsers. */
function MainAction({ label, icon, onPress }: ScreenAction) {
  const theme = useTheme();
  const sidebar = useSidebar();
  if (Platform.OS === 'ios') {
    return (
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable role="button" accessibilityLabel={label} onPress={onPress} style={styles.headerIcon}>
              <Icon name={icon} color={theme.accent} />
            </Pressable>
          ),
        }}
      />
    );
  }
  if (sidebar) {
    return (
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.headerButton}>
              <Button small label={label} icon={icon} onPress={onPress} />
            </View>
          ),
        }}
      />
    );
  }
  return (
    <>
      <Stack.Screen options={{ headerRight: undefined }} />
      <Pressable
        role="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={(state) => [styles.floating, { backgroundColor: theme.accent, opacity: feedback(state) }]}>
        <Icon name={icon} size={24} color={theme.onAccent} />
        <ThemedText type="strong" themeColor="onAccent">
          {label}
        </ThemedText>
      </Pressable>
    </>
  );
}

type CardProps = PropsWithChildren<{
  title?: string;
  /** For `Row`s: edge to edge, with a line between each. */
  list?: boolean;
}>;

export function Card({ title, list, children }: CardProps) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      {title ? (
        <ThemedText type="subtitle" role="heading" style={styles.sectionTitle}>
          {title}
        </ThemedText>
      ) : null}
      <View style={[styles.card, list && styles.list, { backgroundColor: theme.card }]}>
        {list
          ? Children.toArray(children).map((child, i) => (
              <Fragment key={i}>
                {i > 0 ? <View style={[styles.separator, { backgroundColor: theme.border }]} /> : null}
                {child}
              </Fragment>
            ))
          : children}
      </View>
    </View>
  );
}

type RowProps = {
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  value?: string;
  /** Smaller text under the value. */
  note?: string;
  /** Opens another page, and shows an arrow. */
  href?: Href;
  /** The page is in another section: its "back" then leads to that section's first page. */
  elsewhere?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
};

export function Row({ leading, title, subtitle, value, note, href, elsewhere, onPress, accessibilityLabel }: RowProps) {
  const theme = useTheme();
  // Android has no arrows on rows, and a phone-sized browser needs the space for the text.
  const roomy = useSidebar();
  const content = (
    <>
      {leading}
      <View style={styles.rowText}>
        <View style={styles.rowLine}>
          <ThemedText type="strong" style={styles.shrink}>
            {title}
          </ThemedText>
          {value ? (
            <ThemedText type="strong" style={styles.figures}>
              {value}
            </ThemedText>
          ) : null}
        </View>
        {subtitle || note ? (
          <View style={[styles.rowLine, styles.wrap]}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.shrink}>
              {subtitle}
            </ThemedText>
            {note ? (
              <ThemedText type="small" themeColor="textSecondary" style={styles.figures}>
                {note}
              </ThemedText>
            ) : null}
          </View>
        ) : null}
      </View>
      {href && (Platform.OS === 'ios' || roomy) ? <Icon name="chevron" size={16} color={theme.textSecondary} /> : null}
    </>
  );
  const spoken = accessibilityLabel ?? [title, subtitle, value, note].filter(Boolean).join(', ');
  if (href) {
    return (
      <Link href={href} withAnchor={elsewhere} asChild>
        <Pressable role="link" accessibilityLabel={spoken} style={StyleSheet.flatten(styles.row)}>
          {content}
        </Pressable>
      </Link>
    );
  }
  if (onPress) {
    return (
      <Pressable
        role="button"
        accessibilityLabel={spoken}
        onPress={onPress}
        style={(state) => [styles.row, { opacity: feedback(state) }]}>
        {content}
      </Pressable>
    );
  }
  return <View style={styles.row}>{content}</View>;
}

/** An icon on a quiet tile, for the start of a row. */
export function IconTile({ name }: { name: IconName }) {
  const theme = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: theme.soft }]}>
      <Icon name={name} size={20} color={theme.onSoft} />
    </View>
  );
}

type EmptyProps = { icon: IconName; title: string; children: string; action?: ScreenAction };

/** What a page says before there is anything on it. */
export function Empty({ icon, title, children, action }: EmptyProps) {
  return (
    <Card>
      <View style={styles.empty}>
        <IconTile name={icon} />
        <ThemedText type="subtitle" role="heading" style={styles.center}>
          {title}
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.center}>
          {children}
        </ThemedText>
        {action ? <Button kind="secondary" {...action} /> : null}
      </View>
    </Card>
  );
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  icon?: IconName;
  kind?: 'primary' | 'secondary' | 'danger' | 'plain';
  small?: boolean;
  busy?: boolean;
  disabled?: boolean;
  /** Spoken label, when the visible one needs context, e.g. "Remove Ben". */
  accessibilityLabel?: string;
};

export function Button({
  label,
  onPress,
  icon,
  kind = 'primary',
  small,
  busy,
  disabled,
  accessibilityLabel,
}: ButtonProps) {
  const theme = useTheme();
  const inactive = Boolean(busy || disabled);
  const [background, color] = {
    primary: [theme.accent, theme.onAccent],
    secondary: [theme.soft, theme.onSoft],
    danger: [theme.dangerSoft, theme.danger],
    plain: ['transparent', theme.accent],
  }[kind];
  return (
    <Pressable
      role="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={(state) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: background, opacity: inactive ? 0.45 : feedback(state) },
      ]}>
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={20} color={color} /> : null}
          <ThemedText type={small ? 'smallBold' : 'strong'} style={[styles.buttonLabel, { color }]}>
            {label}
          </ThemedText>
        </>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  error,
  style,
  onFocus,
  onBlur,
  ...input
}: TextInputProps & { label: string; hint?: ReactNode; error?: string }) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const locked = input.editable === false;
  return (
    <View style={styles.field}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.textSecondary}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          {
            color: locked ? theme.textSecondary : theme.text,
            backgroundColor: locked ? 'transparent' : theme.field,
            borderColor: error ? theme.danger : locked ? theme.border : focused ? theme.accent : theme.field,
          },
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

type ChipProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: IconName;
  accessibilityLabel?: string;
  disabled?: boolean;
  /** For chips that sit straight on the page instead of in a card. */
  plain?: boolean;
};

/** A choice. A tick marks the chosen ones, so it does not depend on seeing the colour. */
export function Chip({ label, selected, onPress, icon, accessibilityLabel, disabled, plain }: ChipProps) {
  const theme = useTheme();
  const color = selected ? theme.onSoft : theme.text;
  const mark = selected ? 'check' : icon;
  return (
    <Pressable
      role="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      aria-pressed={selected}
      disabled={disabled}
      onPress={onPress}
      style={(state) => [
        styles.chip,
        { backgroundColor: selected ? theme.soft : plain ? theme.card : theme.field, opacity: disabled ? 0.45 : feedback(state) },
      ]}>
      {mark ? <Icon name={mark} size={18} color={color} /> : null}
      <ThemedText type="smallBold" style={{ color }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** A labelled row of chips. */
export function ChipRow({ label, children }: PropsWithChildren<{ label: string }>) {
  return (
    <View role="group" aria-label={label} style={styles.chipRow}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

/** Label on the left, value on the right. */
export function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <ThemedText type={strong ? 'strong' : 'default'} style={styles.lineLabel}>
        {label}
      </ThemedText>
      <ThemedText type={strong ? 'strong' : 'default'} style={styles.figures}>
        {value}
      </ThemedText>
    </View>
  );
}

export function Badge({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: theme.soft }]}>
      <ThemedText type="smallBold" themeColor="onSoft">
        {label}
      </ThemedText>
    </View>
  );
}

type ColumnsProps = { main: ReactNode; side: ReactNode; sideFirst?: boolean };

/** Side by side when there is room; otherwise one after the other. */
export function Columns({ main, side, sideFirst }: ColumnsProps) {
  if (useWide()) {
    return (
      <View style={styles.columns}>
        <View style={styles.mainColumn}>{main}</View>
        <View style={styles.sideColumn}>{side}</View>
      </View>
    );
  }
  return (
    <View style={styles.stack}>
      {sideFirst ? side : main}
      {sideFirst ? main : side}
    </View>
  );
}

export function Loading() {
  const theme = useTheme();
  return <ActivityIndicator accessibilityLabel="Loading" color={theme.accent} style={{ padding: Spacing.five }} />;
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1, padding: Spacing.three, alignItems: 'center' },
  left: { alignItems: 'flex-start' },
  content: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.four, paddingBottom: Spacing.five },
  narrow: { maxWidth: 520 },
  aboveAction: { paddingBottom: 96 },
  headerIcon: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  headerButton: { paddingHorizontal: Spacing.three },
  floating: {
    position: 'absolute',
    right: Spacing.three,
    bottom: Spacing.three,
    minHeight: 56,
    paddingLeft: Spacing.three,
    paddingRight: 20,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    boxShadow: '0 4px 14px rgba(11, 16, 19, 0.28)',
  },
  section: { gap: 10 },
  sectionTitle: { paddingHorizontal: Spacing.one },
  card: { borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.three },
  list: { paddingVertical: Spacing.one, paddingHorizontal: 0, gap: 0 },
  separator: { height: StyleSheet.hairlineWidth, marginHorizontal: Spacing.three },
  row: {
    minHeight: 60,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowText: { flex: 1 },
  rowLine: { flexDirection: 'row', justifyContent: 'space-between', columnGap: 12 },
  wrap: { flexWrap: 'wrap' },
  shrink: { flexShrink: 1 },
  center: { textAlign: 'center' },
  figures: { fontVariant: ['tabular-nums'] },
  tile: { minWidth: 40, minHeight: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.three },
  button: {
    minHeight: 50,
    paddingHorizontal: 20,
    paddingVertical: Spacing.two,
    borderRadius: Radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  buttonLabel: { flexShrink: 1, textAlign: 'center' },
  buttonSmall: { minHeight: 44, paddingHorizontal: Spacing.three },
  field: { gap: 6 },
  input: {
    minHeight: 50,
    borderWidth: 2,
    borderRadius: Radius.field,
    paddingHorizontal: 14,
    fontSize: 17,
    ...(Platform.OS === 'web' && { outlineStyle: 'none' as never }),
  },
  chipRow: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    minHeight: 44,
    minWidth: 52,
    paddingHorizontal: 14,
    borderRadius: Radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.three },
  lineLabel: { flexShrink: 1 },
  stack: { gap: Spacing.four },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.four },
  mainColumn: { flex: 3, gap: Spacing.four },
  sideColumn: { flex: 2, gap: Spacing.four },
  badge: { borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 3 },
});
