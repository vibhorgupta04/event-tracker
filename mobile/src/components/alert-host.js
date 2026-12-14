/**
 * AlertHost:
 *
 *   Renders the app's in-app alerts and action sheets as a sheet that slides up
 *   from the bottom. Mounted once near the root; it subscribes to lib/alert and
 *   shows one themed sheet at a time, queueing any that fire while another is
 *   open (e.g. a success message shown from a button's own handler). Each
 *   non-cancel button becomes a tappable row; a 'cancel' button sits apart at
 *   the bottom and also answers a backdrop tap or the Android back button.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/context/theme';
import { subscribeAlert } from '@/lib/alert';
import { font, radius, spacing } from '@/theme';

export function AlertHost() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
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
  const hasHeader = !!(current.title || current.message);
  const dismiss = () => {
    if (current.options?.cancelable === false) return;
    current.options?.onDismiss?.();
    press(cancelButton);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={dismiss} statusBarTranslucent>
      {/* Tap the backdrop to cancel; the inner Pressable swallows taps on the sheet. */}
      <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={dismiss}>
        <Pressable
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.border, paddingBottom: insets.bottom + spacing.sm },
          ]}
          onPress={() => {}}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          {hasHeader ? (
            <View style={styles.header}>
              {current.title ? <Text style={[styles.title, { color: colors.text }]}>{current.title}</Text> : null}
              {current.message ? <Text style={[styles.message, { color: colors.textMuted }]}>{current.message}</Text> : null}
            </View>
          ) : null}

          <View style={styles.actions}>
            {actions.map((b, i) => (
              <Pressable
                key={`${b.text}-${i}`}
                onPress={() => press(b)}
                style={({ pressed }) => [
                  styles.action,
                  (hasHeader || i > 0) && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                  pressed && { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.actionText, { color: b.style === 'destructive' ? colors.danger : colors.primary }]}>{b.text}</Text>
              </Pressable>
            ))}
          </View>

          {cancelButton ? (
            <Pressable
              onPress={() => press(cancelButton)}
              style={({ pressed }) => [
                styles.cancel,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text style={[styles.actionText, styles.cancelText, { color: colors.text }]}>{cancelButton.text}</Text>
            </Pressable>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    borderTopLeftRadius: radius.lg + 6,
    borderTopRightRadius: radius.lg + 6,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.sm,
    overflow: 'hidden',
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: radius.pill, marginBottom: spacing.sm },
  header: { paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.md },
  title: { fontSize: font.title, fontWeight: '700', textAlign: 'center' },
  message: { fontSize: font.body, lineHeight: 21, textAlign: 'center', paddingTop: spacing.sm },
  actions: {},
  action: { paddingVertical: spacing.md + 2, paddingHorizontal: spacing.lg, alignItems: 'center' },
  actionText: { fontSize: font.body, fontWeight: '600' },
  cancel: {
    marginTop: spacing.sm,
    paddingVertical: spacing.md + 2,
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cancelText: { fontWeight: '700' },
});
