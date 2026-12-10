/**
 * Session token storage (web):
 *
 *   Browsers have no keychain, so the token lives in localStorage. That is
 *   readable by any script on the page, which is fine for local development
 *   but worth revisiting (e.g. an httpOnly cookie) before shipping a web app.
 *
 *   getToken() / saveToken(token) / clearToken()
 */
const TOKEN_KEY = 'session_token';

/**
 * Read the saved token.
 * @returns {Promise<string|null>}
 */
export async function getToken() {
  return window.localStorage.getItem(TOKEN_KEY);
}

/**
 * Save the token.
 * @param {string} token
 * @returns {Promise<void>}
 */
export async function saveToken(token) {
  window.localStorage.setItem(TOKEN_KEY, token);
}

/**
 * Remove the saved token.
 * @returns {Promise<void>}
 */
export async function clearToken() {
  window.localStorage.removeItem(TOKEN_KEY);
}
