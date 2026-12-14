/**
 * Sharing helpers:
 *
 *   shareLink(url, message?)   open the OS share sheet (native) or the Web
 *                              Share dialog, falling back to copying the link
 *   copyLink(url)              copy the link to the clipboard
 *
 *   Both work on web and native. They return a short status string
 *   ('shared' | 'copied' | 'cancelled') so callers can show the right note.
 */
import { Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';

/**
 * Copy text to the clipboard.
 * @param {string} url
 * @returns {Promise<'copied'>}
 */
export async function copyLink(url) {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(url);
  } else {
    await Clipboard.setStringAsync(url);
  }
  return 'copied';
}

/**
 * Share a link through the platform's share UI, or copy it if there is none.
 * @param {string} url
 * @param {string} [message]  text shown alongside the link where supported
 * @returns {Promise<'shared'|'copied'|'cancelled'>}
 */
export async function shareLink(url, message) {
  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: message, text: message, url });
        return 'shared';
      } catch (err) {
        // The user dismissing the dialog is not an error worth surfacing.
        if (err?.name === 'AbortError') return 'cancelled';
      }
    }
    await copyLink(url);
    return 'copied';
  }

  const result = await Share.share(message ? { message: `${message}\n${url}` } : { message: url });
  return result.action === Share.dismissedAction ? 'cancelled' : 'shared';
}
