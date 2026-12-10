/**
 * Session token storage (iOS / Android):
 *
 *   Keeps the token in the device keychain via expo-secure-store.
 *   The web build uses token-store.web.js instead (Metro picks it by
 *   platform), because SecureStore has no browser implementation.
 *
 *   getToken() / saveToken(token) / clearToken()
 */
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'session_token';

/**
 * Read the saved token.
 * @returns {Promise<string|null>}
 */
export function getToken() {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

/**
 * Save the token.
 * @param {string} token
 * @returns {Promise<void>}
 */
export function saveToken(token) {
  return SecureStore.setItemAsync(TOKEN_KEY, token);
}

/**
 * Remove the saved token.
 * @returns {Promise<void>}
 */
export function clearToken() {
  return SecureStore.deleteItemAsync(TOKEN_KEY);
}
