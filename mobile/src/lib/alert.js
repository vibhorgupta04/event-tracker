/**
 * In-app alert / action sheet.
 *
 *   The app never uses the platform's alert: react-native-web's Alert is a
 *   no-op (so web would silently drop confirmations), and the browser's
 *   window.confirm / window.alert look nothing like the app. Instead, this
 *   dispatches to <AlertHost> (mounted once at the root), which renders a
 *   themed dialog. The call signature matches the old Alert.alert, so existing
 *   call sites are unchanged:
 *
 *     alert('Title')
 *     alert('Remove?', 'This cannot be undone.', [
 *       { text: 'Cancel', style: 'cancel' },
 *       { text: 'Remove', style: 'destructive', onPress: () => {} },
 *     ])
 *
 *   A button's `style` is 'default' | 'cancel' | 'destructive'. With no
 *   buttons, a single OK is shown.
 */

let handler = null;

/**
 * Register the host that renders alerts. Returns an unsubscribe function.
 * @param {(req: object) => void} fn
 * @returns {() => void}
 */
export function subscribeAlert(fn) {
  handler = fn;
  return () => {
    if (handler === fn) handler = null;
  };
}

/**
 * Show an alert or action sheet. Matches Alert.alert's signature.
 * @param {string} title
 * @param {string} [message]
 * @param {Array<{ text: string, style?: string, onPress?: () => void }>} [buttons]
 * @param {{ cancelable?: boolean, onDismiss?: () => void }} [options]
 */
export function alert(title, message, buttons, options) {
  const req = {
    title,
    message,
    buttons: buttons && buttons.length ? buttons : [{ text: 'OK', style: 'cancel' }],
    options: options || {},
  };

  if (handler) {
    handler(req);
    return;
  }

  // Before the host mounts (should be rare): show text and run the primary
  // action so nothing is silently lost.
  if (typeof window !== 'undefined' && typeof window.alert === 'function') {
    window.alert([title, message].filter(Boolean).join('\n\n'));
  }
  const action = req.buttons.find((b) => b.style !== 'cancel') || req.buttons[0];
  action?.onPress?.();
}
