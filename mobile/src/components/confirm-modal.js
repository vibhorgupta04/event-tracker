/**
 * ConfirmModal:
 *
 *   A themed yes/no dialog for destructive actions, used in place of Alert so it
 *   looks the same and actually works on web (react-native-web's Alert is a
 *   no-op). The parent owns `visible`; pass `busy` to show a spinner on the
 *   confirm button and block dismissal while the action runs.
 *
 *   <ConfirmModal visible title message confirmLabel destructive busy
 *                 onConfirm onCancel />
 */
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/context/theme';
import { Button } from '@/components/button';
import { font, radius, spacing } from '@/theme';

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
  const dismiss = busy ? undefined : onCancel;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={dismiss} statusBarTranslucent>
      {/* Tap the backdrop to cancel; the inner Pressable swallows taps on the card. */}
      <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={dismiss}>
        <Pressable style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={() => {}}>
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
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.xl,
    gap: spacing.sm,
  },
  title: { fontSize: font.title, fontWeight: '700' },
  message: { fontSize: font.body, lineHeight: 21 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  flex: { flex: 1 },
});
