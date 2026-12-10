/**
 * Screen containers:
 *
 *   <FormScreen>      scrollable, keyboard-aware page for forms
 *   <CenteredState>   full-page spinner or error with a retry button
 */
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/context/theme';
import { Button } from '@/components/button';
import { font, spacing } from '@/theme';

/** Scrollable form page that keeps the focused field above the keyboard. */
export function FormScreen({ children, footer, contentStyle }) {
  const { colors } = useTheme();
  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <ScrollView
        contentContainerStyle={[styles.content, contentStyle]}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
      >
        {children}
      </ScrollView>
      {footer ? <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: colors.background }]}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}

/**
 * Loading spinner, or an error message with "Try again".
 * @param {{ error?: Error, onRetry?: () => void }} props
 */
export function CenteredState({ error, onRetry }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.center, { backgroundColor: colors.background }]}>
      {error ? (
        <>
          <Text style={[styles.errorText, { color: colors.textMuted }]}>{error.message}</Text>
          {onRetry ? <Button title="Try again" variant="secondary" onPress={onRetry} compact /> : null}
        </>
      ) : (
        <ActivityIndicator color={colors.primary} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  footer: { padding: spacing.lg, paddingBottom: spacing.xl, borderTopWidth: StyleSheet.hairlineWidth },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xl },
  errorText: { fontSize: font.body, textAlign: 'center' },
});
