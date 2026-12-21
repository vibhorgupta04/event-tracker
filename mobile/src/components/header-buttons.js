/**
 * Header buttons (shared by every screen header and full-screen sheet)
 *
 *   One look for every header action: a 36px circle with a hairline border on
 *   the surface colour. HeaderBack is that circle with a chevron; the root
 *   layout puts it on every stack screen. HeaderActions sits on the right
 *   with the same edge spacing: one button is a circle, several share a pill.
 *   Forms save from a filled tick circle in the header (useHeaderSave), not
 *   from a footer button.
 */
import { Children, cloneElement, isValidElement, useLayoutEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { font, radius, spacing } from '@/theme';

/**
 * A round header icon button.
 * @param {{ icon: string, onPress?: () => void, label: string, color?: string, style?: object, bare?: boolean }} props
 *   icon is an Ionicons name; color defaults to the text colour; without
 *   onPress it renders as a plain (non-pressable) circle. bare drops the
 *   circle (border + fill) so HeaderActions can seat it inside a shared pill.
 */
export function HeaderIconButton({ icon, onPress, label, color, style, bare }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      hitSlop={bare ? 4 : 8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        bare ? styles.bare : [styles.btn, { borderColor: colors.border, backgroundColor: colors.surface }],
        pressed && { opacity: 0.7 },
        style,
      ]}
    >
      <Ionicons name={icon} size={20} color={color || colors.text} />
    </Pressable>
  );
}

/**
 * A header button with a text label: the same 36px height, border and fill
 * as HeaderIconButton, as a pill. For an action that reads better in words.
 * @param {{ title: string, onPress: () => void, color?: string, label?: string }} props
 *   color defaults to the primary colour; label overrides the spoken name.
 */
export function HeaderTextButton({ title, onPress, color, label }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label || title}
      style={({ pressed }) => [
        styles.textBtn,
        { borderColor: colors.border, backgroundColor: colors.surface },
        pressed && { opacity: 0.7 },
      ]}
    >
      <Text style={[styles.textBtnLabel, { color: color || colors.primary }]} numberOfLines={1}>{title}</Text>
    </Pressable>
  );
}

/**
 * Header-right buttons, inset like the back button. One button stays a
 * circle; two or more share a single pill with the same height and border.
 * @param {{ children: React.ReactNode }} props  HeaderIconButton elements
 */
export function HeaderActions({ children }) {
  const { colors } = useTheme();
  const buttons = Children.toArray(children).filter(isValidElement);
  if (buttons.length < 2) return <View style={styles.actions}>{buttons}</View>;
  return (
    <View style={[styles.actions, styles.pill, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      {buttons.map((b) => cloneElement(b, { bare: true }))}
    </View>
  );
}

/**
 * The filled tick that saves a form: the same 36px circle, in the primary
 * colour. Shows a spinner while saving and fades when it can't be pressed.
 * @param {{ onPress: () => void, label?: string, loading?: boolean, disabled?: boolean }} props
 */
export function HeaderSaveButton({ onPress, label = 'Save', loading = false, disabled = false }) {
  const { colors } = useTheme();
  const inactive = loading || disabled;
  return (
    <Pressable
      onPress={inactive ? undefined : onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.btn,
        { borderColor: colors.primary, backgroundColor: colors.primary, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={colors.primaryText} /> : <Ionicons name="checkmark" size={22} color={colors.primaryText} />}
    </Pressable>
  );
}

/**
 * Puts the save tick in the current screen's header (top right), replacing
 * a footer "Save" button. Call it from the form component itself.
 * @param {{ onPress: () => void, label?: string, loading?: boolean, disabled?: boolean }} opts
 */
export function useHeaderSave({ onPress, label, loading, disabled }) {
  const navigation = useNavigation();
  // Keep the latest handler without re-setting header options every render.
  const handler = useRef(onPress);
  useLayoutEffect(() => {
    handler.current = onPress;
  });
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <HeaderActions>
          <HeaderSaveButton label={label} loading={loading} disabled={disabled} onPress={() => handler.current()} />
        </HeaderActions>
      ),
    });
  }, [navigation, label, loading, disabled]);
}

/**
 * The app-wide header back button. Goes back when there is a previous screen;
 * when the screen is first in the stack (a web refresh or deep link), goes to
 * Events.
 * @param {{ canGoBack?: boolean }} props  whether the navigator has a previous screen
 */
export function HeaderBack({ canGoBack }) {
  return (
    <HeaderIconButton
      icon="chevron-back"
      label={canGoBack ? 'Back' : 'Back to events'}
      onPress={() => (canGoBack ? router.back() : router.replace('/'))}
      style={styles.back}
    />
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBtn: {
    height: 36,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBtnLabel: { fontSize: font.small, fontWeight: '700' },
  back: { marginLeft: spacing.xs },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginRight: spacing.xs },
  pill: { height: 36, gap: 0, paddingHorizontal: spacing.xs, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
  bare: { height: 36, paddingHorizontal: spacing.sm + 2, alignItems: 'center', justifyContent: 'center' },
});
