/**
 * AlertHost:
 *
 *   Renders the app's in-app alerts and action sheets as a bottom sheet.
 *   Mounted once near the root; it subscribes to lib/alert and shows one
 *   themed sheet at a time, queueing any that fire while another is open
 *   (e.g. a success message shown from a button's own handler). Each
 *   non-cancel button becomes a tappable row; a 'cancel' button sits apart at
 *   the bottom and also answers a backdrop tap or the Android back button.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/context/theme';
import { BottomSheet } from '@/components/bottom-sheet';
import { subscribeAlert } from '@/lib/alert';
import { font, radius, spacing } from '@/theme';

export function AlertHost() {
  const { colors } = useTheme();
  // The alert awaiting an answer (null once answered)…
  const [current, setCurrent] = useState(null);
  // …and what the sheet draws, kept through its closing animation.
  const [shown, setShown] = useState(null);
  const queue = useRef([]);
  const showing = useRef(false);

  // Show the next queued alert, unless one is already up.
  const showNext = useCallback(() => {
    if (showing.current) return;
    const next = queue.current.shift();
    if (!next) return;
    showing.current = true;
    setCurrent(next);
    setShown(next);
  }, []);

  useEffect(() => subscribeAlert((req) => {
    queue.current.push(req);
    showNext();
  }), [showNext]);

  /** Close the sheet, then run the button's handler and show any next one. */
  const press = (button) => {
    showing.current = false;
    setCurrent(null);
    requestAnimationFrame(() => {
      button?.onPress?.();
      showNext();
    });
  };

  if (!shown) return null;

  const cancelButton = shown.buttons.find((b) => b.style === 'cancel');
  const actions = shown.buttons.filter((b) => b.style !== 'cancel');
  const hasHeader = !!(shown.title || shown.message);
  const dismiss = () => {
    if (!current || shown.options?.cancelable === false) return;
    shown.options?.onDismiss?.();
    press(cancelButton);
  };

  return (
    <BottomSheet visible={!!current} onClose={dismiss}>
      {hasHeader ? (
        <View style={styles.header}>
          {shown.title ? <Text style={[styles.title, { color: colors.text }]}>{shown.title}</Text> : null}
          {shown.message ? <Text style={[styles.message, { color: colors.textMuted }]}>{shown.message}</Text> : null}
        </View>
      ) : null}

      <View>
        {actions.map((b, i) => (
          <Pressable
            key={`${b.text}-${i}`}
            onPress={() => current && press(b)}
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
          onPress={() => current && press(cancelButton)}
          style={({ pressed }) => [
            styles.cancel,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Text style={[styles.actionText, styles.cancelText, { color: colors.text }]}>{cancelButton.text}</Text>
        </Pressable>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.md },
  title: { fontSize: font.title, fontWeight: '700', textAlign: 'center' },
  message: { fontSize: font.body, lineHeight: 21, textAlign: 'center', paddingTop: spacing.sm },
  action: { paddingVertical: spacing.md + 2, paddingHorizontal: spacing.lg, alignItems: 'center', borderRadius: radius.md },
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
