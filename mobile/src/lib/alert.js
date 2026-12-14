/**
 * Cross-platform alert.
 *
 *   react-native-web ships Alert as a no-op (`static alert() {}`), so on web the
 *   native Alert.alert shows nothing and its button `onPress` callbacks never
 *   run — which silently breaks every confirmation and delete flow. This wrapper
 *   keeps the exact native behaviour on iOS/Android and reproduces the same
 *   contract on web with the browser's window.confirm / window.alert.
 *
 *   Use it anywhere you would call Alert.alert; the signature matches.
 */
import { Alert as RNAlert, Platform } from 'react-native';

/**
 * Show an alert. On native this is Alert.alert verbatim. On web:
 *   - no actionable button  -> window.alert, then the (cancel) button's onPress
 *   - one actionable button -> window.confirm; OK runs it, Cancel the cancel button
 *   - several actionable     -> each is offered in turn with window.confirm
 * @param {string} title
 * @param {string} [message]
 * @param {Array<{ text: string, style?: string, onPress?: () => void }>} [buttons]
 * @param {object} [options]
 */
export function alert(title, message, buttons, options) {
  if (Platform.OS !== 'web') {
    RNAlert.alert(title, message, buttons, options);
    return;
  }

  const text = [title, message].filter(Boolean).join('\n\n');
  const list = buttons || [];
  const cancel = list.find((b) => b.style === 'cancel');
  const actions = list.filter((b) => b.style !== 'cancel');

  // A plain notification: nothing to confirm.
  if (actions.length === 0) {
    window.alert(text);
    cancel?.onPress?.();
    return;
  }

  // One action (with an optional Cancel): a single confirm box.
  if (actions.length === 1) {
    if (window.confirm(text)) actions[0].onPress?.();
    else cancel?.onPress?.();
    return;
  }

  // Several actions: window.confirm is yes/no only, so offer each in turn.
  for (const action of actions) {
    if (window.confirm(`${text ? `${text}\n\n` : ''}${action.text}?`)) {
      action.onPress?.();
      return;
    }
  }
  cancel?.onPress?.();
}
