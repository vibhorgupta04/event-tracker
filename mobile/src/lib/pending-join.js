/**
 * Pending invite-link join:
 *
 *   When someone opens an invite link while signed out, we remember the link's
 *   token here, send them to sign in, and finish joining once they are back
 *   (the Events screen calls takePendingJoin after sign-in). It lives only in
 *   memory for the current app session, which is all the sign-in detour needs.
 */
let pendingToken = null;

/** Remember a token to join with after signing in. */
export function setPendingJoin(token) {
  pendingToken = token || null;
}

/** Take the saved token (clearing it), or null if there is none. */
export function takePendingJoin() {
  const token = pendingToken;
  pendingToken = null;
  return token;
}
