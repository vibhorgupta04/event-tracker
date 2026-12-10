/**
 * API client:
 *
 *   Thin wrapper over fetch for the Express backend at EXPO_PUBLIC_API_URL.
 *
 *     api.get(path)            api.post(path, body)
 *     api.patch(path, body)    api.del(path)
 *
 *   `body` may be a plain object (sent as JSON) or a FormData (multipart, for
 *   bill uploads). The session token is attached automatically. Errors are
 *   thrown as ApiError with the server's message, ready to show to the user.
 *   A 401 calls the handler registered with `onUnauthorized` (the auth
 *   context signs the user out).
 */

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');

let authToken = null;
let unauthorizedHandler = null;

/** Set (or clear with null) the bearer token used for every request. */
export function setAuthToken(token) {
  authToken = token;
}

/** Current token, for requests made outside this client (bill images). */
export function getAuthToken() {
  return authToken;
}

/** Register what to do when the server says the session is no longer valid. */
export function onUnauthorized(handler) {
  unauthorizedHandler = handler;
}

/** Error carrying the HTTP status and a user-facing message. */
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Perform a request and return the parsed JSON (or null for 204).
 * @param {string} method
 * @param {string} path   e.g. "/events"
 * @param {object|FormData} [body]
 */
async function request(method, path, body) {
  const headers = { Accept: 'application/json' };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;

  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body && !isForm) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers,
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
  } catch {
    throw new ApiError(0, `Can't reach the server at ${API_URL}. Check your connection.`);
  }

  if (res.status === 204) return null;

  let data = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON body; fall through with data = null.
  }

  if (!res.ok) {
    if (res.status === 401 && authToken && unauthorizedHandler) unauthorizedHandler();
    throw new ApiError(res.status, data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  patch: (path, body) => request('PATCH', path, body),
  del: (path) => request('DELETE', path),
};
