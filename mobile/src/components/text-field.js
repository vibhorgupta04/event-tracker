/**
 * TextField:
 *
 *   A labelled text input that takes every TextInput prop, plus:
 *     label    shown above the field
 *     error    red helper text under the field
 *     prefix   fixed text before the value (e.g. the currency symbol)
 *
 *   A field with `secureTextEntry` (a password) gets an eye button at the
 *   right that shows or hides what was typed.
 */
import { forwardRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { font, radius, spacing } from '@/theme';

/** Border colour by state: error wins, then focus, then the resting border. */
function borderColorFor({ colors, error, focused }) {
  if (error) return colors.danger;
  if (focused) return colors.primary;
  return colors.border;
}

export const TextField = forwardRef(function TextField(
  { label, error, prefix, style, multiline, onFocus, onBlur, secureTextEntry, ...props },
  ref
) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  // Track focus so the box can show an intentional, branded ring. On web this
  // also lets us drop the browser's default outline (the stray white line) and
  // replace it with our own, theme-matched highlight.
  const handleFocus = (e) => {
    setFocused(true);
    onFocus?.(e);
  };
  const handleBlur = (e) => {
    setFocused(false);
    onBlur?.(e);
  };

  const borderColor = borderColorFor({ colors, error, focused });

  return (
    <View style={[styles.wrap, style]}>
      {label ? <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text> : null}
      <View
        style={[
          styles.box,
          multiline && styles.multiline,
          { backgroundColor: colors.surface, borderColor },
          focused && { boxShadow: `0 0 0 3px ${error ? colors.dangerSoft : colors.primarySoft}` },
        ]}
      >
        {prefix ? <Text style={[styles.prefix, { color: colors.textMuted }]}>{prefix}</Text> : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.primary}
          multiline={multiline}
          onFocus={handleFocus}
          onBlur={handleBlur}
          style={[styles.input, multiline && styles.inputMultiline, webReset, { color: colors.text }]}
          secureTextEntry={Boolean(secureTextEntry) && !revealed}
          {...props}
        />
        {secureTextEntry ? (
          <Pressable
            onPress={() => setRevealed((r) => !r)}
            hitSlop={8}
            style={styles.eye}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
          >
            <Ionicons name={revealed ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
    </View>
  );
});

// Remove the browser's default focus outline on web; our box draws the ring instead.
const webReset = Platform.OS === 'web' ? { outlineStyle: 'none' } : null;

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs + 2 },
  label: { fontSize: font.small, fontWeight: '500' },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 46,
  },
  multiline: { alignItems: 'flex-start', paddingVertical: spacing.sm },
  prefix: { fontSize: font.body, marginRight: spacing.xs },
  input: { flex: 1, fontSize: font.body, paddingVertical: spacing.sm },
  inputMultiline: { minHeight: 90, textAlignVertical: 'top' },
  eye: { marginLeft: spacing.sm, padding: spacing.xs },
  error: { fontSize: font.caption },
});
