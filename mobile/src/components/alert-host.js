/**
 * AlertHost:
 *
 *   Renders the app's in-app alerts and action sheets. Mounted once near the
 *   root; it subscribes to lib/alert and shows one themed dialog at a time,
 *   queueing any that fire while another is open (e.g. a success message shown
 *   from a button's own handler). Each non-cancel button becomes a tappable
 *   row; a 'cancel' button sits apart at the bottom and also answers a backdrop
 *   tap or the Android back button.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/context/theme';
import { subscribeAlert } from '@/lib/alert';
import { font, radius, spacing } from '@/theme';

export function AlertHost() {
  const { colors } = useTheme();
  const [current, setCurrent] = useState(null);
  const queue = useRef([]);
  const showing = useRef(false);

  // Show the next queued alert, unless one is already up.
  const showNext = useCallback(() => {
    if (showing.current) return;
    const next = queue.current.shift();
    if (!next) return;
    showing.current = true;
    setCurrent(next);
  }, []);

  useEffect(() => subscribeAlert((req) => {
    queue.current.push(req);
    showNext();
  }), [showNext]);

  /** Close the dialog, then run the button's handler and show any next one. */
  const press = (button) => {
    showing.current = false;
    setCurrent(null);
    requestAnimationFrame(() => {
      button?.onPress?.();
      showNext();
    });
  };

  if (!current) return null;

  const cancelButton = current.buttons.find((b) => b.style === 'cancel');
  const actions = current.buttons.filter((b) => b.style !== 'cancel');
  const dismiss = () => {
    if (current.options?.cancelable === false) return;
    current.options?.onDismiss?.();
    press(cancelButton);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismiss} statusBarTranslucent>
      <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={dismiss}>
        <Pressable style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={() => {}}>
          {current.title ? <Text style={[styles.title, { color: colors.text }]}>{current.title}</Text> : null}
          {current.message ? <Text style={[styles.message, { color: colors.textMuted }]}>{current.message}</Text> : null}

          <View style={styles.actions}>
            {actions.map((b, i) => (
              <Pressable
                key={`${b.text}-${i}`}
                onPress={() => press(b)}
                style={({ pressed }) => [
                  styles.action,
                  { borderTopColor: colors.border },
                  i === 0 && styles.firstAction,
                  pressed && { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.actionText, { color: b.style === 'destructive' ? colors.danger : colors.primary }]}>{b.text}</Text>
              </Pressable>
            ))}

            {cancelButton ? (
              <Pressable
                onPress={() => press(cancelButton)}
                style={({ pressed }) => [styles.action, styles.cancel, { borderTopColor: colors.border }, pressed && { backgroundColor: colors.surfaceAlt }]}
              >
                <Text style={[styles.actionText, styles.cancelText, { color: colors.text }]}>{cancelButton.text}</Text>
              </Pressable>
            ) : null}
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
    overflow: 'hidden',
  },
  title: { fontSize: font.title, fontWeight: '700', textAlign: 'center', paddingHorizontal: spacing.xl, paddingTop: spacing.xl },
  message: { fontSize: font.body, lineHeight: 21, textAlign: 'center', paddingHorizontal: spacing.xl, paddingTop: spacing.sm },
  actions: { marginTop: spacing.xl },
  action: { paddingVertical: spacing.md + 2, paddingHorizontal: spacing.lg, alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth },
  firstAction: {},
  actionText: { fontSize: font.body, fontWeight: '600' },
  cancel: {},
  cancelText: { fontWeight: '700' },
});
