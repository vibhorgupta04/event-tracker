/**
 * BottomSheet:
 *
 *   The one bottom sheet every picker, alert and confirm dialog uses.
 *
 *   <BottomSheet visible onClose full style>{content}</BottomSheet>
 *
 *   The backdrop fades in while the sheet springs up from below (two separate
 *   animations, rather than Modal's "slide" which drags the dimmed backdrop up
 *   with the sheet). Closing plays both in reverse before the Modal unmounts.
 *   On web a Modal renders outside the app's centred 480px column, so the
 *   sheet re-creates that column: only the app area dims, the desktop around
 *   it stays clear. A tap anywhere outside the sheet calls onClose (omit
 *   onClose to make it undismissable, e.g. while an action is running).
 */
import { useEffect, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/context/theme';
import { radius, spacing } from '@/theme';

const native = Platform.OS !== 'web';

/**
 * @param {{ visible: boolean, onClose?: () => void, full?: boolean, style?: object, children: React.ReactNode }} props
 *   style is merged into the sheet (e.g. its horizontal padding or gap).
 *   full makes it a full-height page (no handle, square corners) that still
 *   slides up over the dimmed screen and stays inside the column on web.
 */
export function BottomSheet({ visible, onClose, full = false, style, children }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // Stay mounted through the closing animation, then unmount the Modal.
  const [mounted, setMounted] = useState(visible);
  // Stable animated values for the backdrop's opacity and the sheet's offset.
  const [fade] = useState(() => new Animated.Value(0));
  const [slide] = useState(() => new Animated.Value(height));

  // Mount as soon as the sheet should show (adjusting state while rendering
  // is React's pattern for deriving state from a prop change).
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(fade, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: native }),
        Animated.spring(slide, { toValue: 0, damping: 26, stiffness: 260, mass: 0.9, useNativeDriver: native }),
      ]).start();
      return undefined;
    }
    const anim = Animated.parallel([
      Animated.timing(fade, { toValue: 0, duration: 180, easing: Easing.in(Easing.quad), useNativeDriver: native }),
      Animated.timing(slide, { toValue: height, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: native }),
    ]);
    anim.start(({ finished }) => finished && setMounted(false));
    return () => anim.stop();
  }, [visible, fade, slide, height]);

  if (!mounted) return null;

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {/* Outside the app column on web: clear, but a tap still closes. */}
      <Pressable style={styles.outer} onPress={onClose} accessible={false}>
        <View style={styles.column}>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay, opacity: fade }]} />
          {/* Tap the dimmed area to close; the sheet below swallows its own taps. */}
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
          <Animated.View
            // Claim touches on the sheet itself so they never reach the
            // tap-to-close layers behind it.
            onStartShouldSetResponder={() => true}
            style={[
              styles.sheet,
              full && styles.full,
              { backgroundColor: colors.surface, borderColor: colors.border, paddingBottom: insets.bottom + spacing.sm },
              { transform: [{ translateY: slide }] },
              style,
            ]}
          >
            {full ? null : <View style={[styles.handle, { backgroundColor: colors.border }]} />}
            {children}
          </Animated.View>
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center', ...(native ? null : { cursor: 'default' }) },
  // Same box as the root layout's web frame column.
  column: { flex: 1, width: '100%', maxWidth: 480, justifyContent: 'flex-end', overflow: 'hidden' },
  sheet: {
    width: '100%',
    borderTopLeftRadius: radius.lg + 6,
    borderTopRightRadius: radius.lg + 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  // Full-height page: fills the column; on web keeps the frame's side edges.
  full: {
    flex: 1,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderTopWidth: 0,
    borderLeftWidth: native ? 0 : 1,
    borderRightWidth: native ? 0 : 1,
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: radius.pill, marginBottom: spacing.sm },
});
