/**
 * Session:
 *
 *   Keeps the signed-in user and their token. The token is stored by
 *   lib/token-store (keychain on phones, localStorage on web) and restored
 *   on launch; the profile
 *   is refreshed from GET /me so edits made elsewhere show up.
 *
 *   useAuth() -> { user, ready, signIn(token, user), signOut(), setUser(user) }
 *
 *   `ready` is false until the stored session has been checked, so the
 *   router does not flash the sign-in screen for a signed-in user.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, onUnauthorized, setAuthToken } from '@/lib/api';
import { clearToken, getToken, saveToken } from '@/lib/token-store';

const AuthContext = createContext(null);

/** Provides the session to the whole app. */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  /** Forget the session locally (the JWT simply expires server-side). */
  const signOut = useCallback(async () => {
    setAuthToken(null);
    setUser(null);
    await clearToken().catch(() => {});
  }, []);

  /** Store a fresh session returned by sign-in, sign-up verification or a password reset. */
  const signIn = useCallback(async (token, nextUser) => {
    setAuthToken(token);
    await saveToken(token);
    setUser(nextUser);
  }, []);

  // Restore a saved session on launch.
  useEffect(() => {
    onUnauthorized(() => signOut());
    (async () => {
      try {
        const token = await getToken();
        if (token) {
          setAuthToken(token);
          const { user: me } = await api.get('/me');
          setUser(me);
        }
      } catch (err) {
        // 401 already signed us out; a network error keeps the user signed
        // out for now rather than showing stale data.
        if (err.status !== 401) setAuthToken(null);
      } finally {
        setReady(true);
      }
    })();
  }, [signOut]);

  const value = useMemo(() => ({ user, ready, signIn, signOut, setUser }), [user, ready, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Read the session; must be used under AuthProvider. */
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
