import { Link, Stack, type Href } from 'expo-router';
import { Children, Fragment, isValidElement, useId, useState, type PropsWithChildren, type ReactNode } from 'react';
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

import { Icon, sfSymbol, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Palettes } from '@/constants/palette';
import { look, MaxContentWidth, Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useSidebar, useWide } from '@/hooks/use-wide';

/** Pressed, and hovered with a mouse on the web. Android shows a ripple instead; see useRipple. */
const feedback = (state: PressableStateCallbackType) =>
  look === 'android' ? 1 : state.pressed ? 0.7 : (state as { hovered?: boolean }).hovered ? 0.88 : 1;

/** Android's answer to a touch, in the colour of what is on the surface. Other platforms ignore it. */
export function useRipple(on: ThemeColor = 'text') {
  return { color: `${useTheme()[on]}1F`, foreground: true };
}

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
  const ripple = useRipple('onFloating');
  if (Platform.OS === 'ios') {
    // The system's own button, which is Liquid Glass from iOS 26 on. It draws a white symbol, so the tint stays dark.
    return (
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={sfSymbol(icon)}
          variant="prominent"
          tintColor={Palettes.ios.light.accent}
          accessibilityLabel={label}
          onPress={onPress}
        />
      </Stack.Toolbar>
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
        android_ripple={ripple}
        style={(state) => [styles.floating, { backgroundColor: theme.floating, opacity: feedback(state) }]}>
        <Icon name={icon} size={24} color={theme.onFloating} />
        <ThemedText type="strong" themeColor="onFloating">
          {label}
        </ThemedText>
      </Pressable>
    </>
  );
}

type CardProps = PropsWithChildren<{
  title?: string;
  /** For `Row`s: edge to edge, with a line between each. On Android each is its own surface, a sliver apart. */
  list?: boolean;
}>;

export function Card({ title, list, children }: CardProps) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      {title ? (
        <ThemedText
          type="section"
          role="heading"
          themeColor={look === 'android' ? 'accent' : 'text'}
          style={styles.sectionTitle}>
          {title}
        </ThemedText>
      ) : null}
      {list ? (
        <List>{children}</List>
      ) : (
        <View style={[styles.card, { backgroundColor: theme.card }]}>{children}</View>
      )}
    </View>
  );
}

function List({ children }: PropsWithChildren) {
  const theme = useTheme();
  const items = Children.toArray(children);
  if (look === 'android') {
    return (
      <View style={styles.segments}>
        {items.map((child, i) => (
          <View
            key={i}
            style={[
              styles.segment,
              { backgroundColor: theme.card },
              i === 0 && styles.firstSegment,
              i === items.length - 1 && styles.lastSegment,
            ]}>
            {child}
          </View>
        ))}
      </View>
    );
  }
  return (
    <View {...insideRing} style={[styles.list, { backgroundColor: theme.card }]}>
      {items.map((child, i) => (
        <Fragment key={i}>
          {i > 0 ? (
            <View style={[styles.separator, { backgroundColor: theme.border }, look === 'ios' && startsWithPicture(child) && styles.inset]} />
          ) : null}
          {child}
        </Fragment>
      ))}
    </View>
  );
}

/** Lists cut off what sticks out, so global.css draws the ring around a focused row inside it. */
const insideRing = Platform.OS === 'web' && { dataSet: { ring: 'inside' } };

/** Apple starts the line between rows where their text starts. */
const startsWithPicture = (row: ReactNode) => isValidElement<{ leading?: ReactNode }>(row) && Boolean(row.props.leading);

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
  const ripple = useRipple();
  const [pressed, setPressed] = useState(false);
  const touch = { android_ripple: ripple, onPressIn: () => setPressed(true), onPressOut: () => setPressed(false) };
  const style = [styles.row, pressed && look !== 'android' && { backgroundColor: theme.field }];
  const content = (
    <>
      {leading}
      <View style={styles.rowText}>
        <View style={styles.rowLine}>
          <ThemedText type={look === 'web' ? 'strong' : 'default'} style={styles.shrink}>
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
      {href && (look === 'ios' || roomy) ? <Icon name="chevron" size={16} color={theme.textSecondary} /> : null}
    </>
  );
  const spoken = accessibilityLabel ?? [title, subtitle, value, note].filter(Boolean).join(', ');
  if (href) {
    return (
      <Link href={href} withAnchor={elsewhere} asChild>
        <Pressable role="link" accessibilityLabel={spoken} style={StyleSheet.flatten(style)} {...touch}>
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
        style={style}
        {...touch}>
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
  const [background, on] = (
    {
      primary: [theme.accent, 'onAccent'],
      secondary: [theme.soft, 'onSoft'],
      danger: [theme.dangerSoft, 'danger'],
      plain: ['transparent', 'accent'],
    } as const
  )[kind];
  const color = theme[on];
  const ripple = useRipple(on);
  return (
    <Pressable
      role="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      android_ripple={ripple}
      hitSlop={small && look === 'android' ? 4 : 0}
      style={(state) => [
        styles.button,
        small && styles.buttonSmall,
        look === 'android' && state.pressed && styles.buttonPressed,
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

type FieldBoxProps = PropsWithChildren<{ label: string; focused?: boolean; locked?: boolean; error?: boolean }>;

/**
 * The label and box around something that can be filled in. Its content should use `fieldContent`, so
 * that all of the box can be touched. Material puts the label inside, over a line that thickens.
 */
export function FieldBox({ label, focused, locked, error, children }: FieldBoxProps) {
  const theme = useTheme();
  if (look === 'android') {
    const mark = error ? 'danger' : focused ? 'accent' : 'textSecondary';
    return (
      <View style={[styles.materialBox, { backgroundColor: locked ? 'transparent' : theme.field }]}>
        <ThemedText type="caption" themeColor={mark} numberOfLines={1} style={styles.materialLabel}>
          {label}
        </ThemedText>
        {children}
        <View style={[styles.indicator, { height: focused || error ? 2 : 1, backgroundColor: locked ? theme.border : theme[mark] }]} />
      </View>
    );
  }
  return (
    <View style={styles.field}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <View
        style={[
          styles.box,
          {
            backgroundColor: locked ? 'transparent' : theme.field,
            borderColor: error ? theme.danger : locked ? theme.border : focused ? theme.accent : look === 'web' ? theme.outline : theme.field,
          },
        ]}>
        {children}
      </View>
    </View>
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
  const hintId = useId();
  // Browsers read the hint out with the field this way. Phones have accessibilityHint.
  const described = Platform.OS === 'web' ? { 'aria-describedby': hint || error ? hintId : undefined, 'aria-invalid': Boolean(error) } : null;
  return (
    <View style={styles.field}>
      <FieldBox label={label} focused={focused} locked={locked} error={Boolean(error)}>
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={typeof hint === 'string' ? hint : undefined}
          {...described}
          placeholderTextColor={theme.textSecondary}
          selectionColor={theme.accent}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[fieldContent, styles.input, { color: locked ? theme.textSecondary : theme.text }, style]}
          {...input}
        />
      </FieldBox>
      <ErrorText id={hintId}>{error}</ErrorText>
      {hint && !error ? (
        <ThemedText id={hintId} type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

export function ErrorText({ children, id }: { children?: string; id?: string }) {
  if (!children) return null;
  return (
    <ThemedText id={id} role="alert" type="small" themeColor="danger">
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
  const ripple = useRipple();
  // Material outlines the choices that are not taken; the others fill them.
  const outlined = look === 'android' && !selected;
  return (
    <Pressable
      role="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      aria-pressed={selected}
      disabled={disabled}
      onPress={onPress}
      android_ripple={ripple}
      hitSlop={chipSlop}
      style={(state) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.soft : outlined ? 'transparent' : plain ? theme.card : theme.field,
          borderColor: outlined ? theme.outline : 'transparent',
          opacity: disabled ? 0.45 : feedback(state),
        },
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

// Material's chips are 32 high and Apple's buttons 40; both can be touched over a larger area.
const chipSlop = { ios: { top: 2, bottom: 2 }, android: { top: 8, bottom: 8, left: 4, right: 4 }, web: undefined }[look];

/** Room inside a FieldBox. */
export const fieldContent = StyleSheet.create({
  room: look === 'android' ? { minHeight: 56, paddingHorizontal: 16, paddingTop: 24, paddingBottom: 8 } : { minHeight: 46, paddingHorizontal: 14 },
}).room;

/** Apple's list icons are a little smaller. */
const tileSize = look === 'ios' ? 36 : 40;

const styles = StyleSheet.create({
  screen: { flexGrow: 1, padding: Spacing.three, alignItems: 'center' },
  left: { alignItems: 'flex-start' },
  content: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.four, paddingBottom: Spacing.five },
  narrow: { maxWidth: 520 },
  aboveAction: { paddingBottom: 96 },
  headerButton: { paddingHorizontal: Spacing.three },
  floating: {
    position: 'absolute',
    right: Spacing.three,
    bottom: Spacing.three,
    minHeight: 56,
    paddingLeft: Spacing.three,
    paddingRight: 20,
    borderRadius: Radius.floating,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    boxShadow: '0 4px 14px rgba(11, 16, 19, 0.28)',
  },
  section: { gap: 10 },
  sectionTitle: { paddingHorizontal: look === 'web' ? Spacing.one : Spacing.three },
  card: { borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.three },
  list: { borderRadius: Radius.card, overflow: 'hidden', paddingVertical: look === 'web' ? Spacing.one : 0 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: Spacing.three, marginRight: Spacing.three },
  inset: { marginLeft: Spacing.three + 36 + 12 },
  segments: { gap: 2 },
  segment: { borderRadius: Radius.inner, overflow: 'hidden' },
  firstSegment: { borderTopLeftRadius: Radius.card, borderTopRightRadius: Radius.card },
  lastSegment: { borderBottomLeftRadius: Radius.card, borderBottomRightRadius: Radius.card },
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
  tile: { minWidth: tileSize, minHeight: tileSize, borderRadius: Radius.tile, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.three },
  button: {
    minHeight: 50,
    paddingHorizontal: 20,
    paddingVertical: Spacing.two,
    borderRadius: Radius.full,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  // Material's buttons get squarer under a finger.
  buttonPressed: { borderRadius: 16 },
  buttonLabel: { flexShrink: 1, textAlign: 'center' },
  buttonSmall: { minHeight: look === 'android' ? 40 : 44, paddingHorizontal: Spacing.three },
  field: { gap: 6 },
  box: { borderWidth: 2, borderRadius: Radius.field },
  materialBox: { borderTopLeftRadius: Radius.field, borderTopRightRadius: Radius.field, overflow: 'hidden' },
  materialLabel: { position: 'absolute', top: 8, left: 16, right: 16, zIndex: 1, pointerEvents: 'none' },
  indicator: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  input: {
    fontSize: look === 'android' ? 16 : 17,
    ...(Platform.OS === 'web' && { outlineStyle: 'none' as never }),
  },
  chipRow: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    minHeight: { ios: 40, android: 32, web: 44 }[look],
    minWidth: 52,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderRadius: Radius.chip,
    overflow: 'hidden',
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
