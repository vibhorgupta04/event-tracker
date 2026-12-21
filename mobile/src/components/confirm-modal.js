/**
 * ConfirmModal:
 *
 *   A themed yes/no bottom sheet for destructive actions, used in place of
 *   Alert so it looks the same and actually works on web (react-native-web's
 *   Alert is a no-op). The parent owns `visible`; pass `busy` to show a
 *   spinner on the confirm button and block dismissal while the action runs.
 *
 *   <ConfirmModal visible title message confirmLabel destructive busy
 *                 onConfirm onCancel />
 */
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/context/theme';
import { Button } from '@/components/button';
import { BottomSheet } from '@/components/bottom-sheet';
import { font, spacing } from '@/theme';

export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  const { colors } = useTheme();

  return (
    <BottomSheet visible={visible} onClose={busy ? undefined : onCancel} style={styles.sheet}>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      {message ? <Text style={[styles.message, { color: colors.textMuted }]}>{message}</Text> : null}
      <View style={styles.actions}>
        <Button title={cancelLabel} variant="secondary" onPress={onCancel} disabled={busy} style={styles.flex} />
        <Button
          title={confirmLabel}
          variant={destructive ? 'danger' : 'primary'}
          onPress={onConfirm}
          loading={busy}
          style={styles.flex}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: spacing.xl, gap: spacing.sm },
  title: { fontSize: font.title, fontWeight: '700', marginTop: spacing.xs },
  message: { fontSize: font.body, lineHeight: 21 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.sm },
  flex: { flex: 1 },
});
