/**
 * TextField:
 *
 *   A labelled text input that takes every TextInput prop, plus:
 *     label    shown above the field
 *     error    red helper text under the field
 *     prefix   fixed text before the value (e.g. the currency symbol)
 */
import { forwardRef } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/context/theme';
import { font, radius, spacing } from '@/theme';

export const TextField = forwardRef(function TextField({ label, error, prefix, style, multiline, ...props }, ref) {
  const { colors } = useTheme();

  return (
    <View style={[styles.wrap, style]}>
      {label ? <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text> : null}
      <View
        style={[
          styles.box,
          multiline && styles.multiline,
          { backgroundColor: colors.surface, borderColor: error ? colors.danger : colors.border },
        ]}
      >
        {prefix ? <Text style={[styles.prefix, { color: colors.textMuted }]}>{prefix}</Text> : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.primary}
          multiline={multiline}
          style={[styles.input, multiline && styles.inputMultiline, { color: colors.text }]}
          {...props}
        />
      </View>
      {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs + 2 },
  label: { fontSize: font.small, fontWeight: '500' },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 50,
  },
  multiline: { alignItems: 'flex-start', paddingVertical: spacing.sm },
  prefix: { fontSize: font.body, marginRight: spacing.xs },
  input: { flex: 1, fontSize: font.body, paddingVertical: spacing.sm },
  inputMultiline: { minHeight: 90, textAlignVertical: 'top' },
  error: { fontSize: font.caption },
});
