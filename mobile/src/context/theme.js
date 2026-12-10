/**
 * Appearance (light / dark / system):
 *
 *   The user's choice is saved in AsyncStorage and applied app-wide with
 *   `Appearance.setColorScheme`, which also makes native pieces (headers,
 *   tab bar, date picker, alerts, status bar) follow it. "system" passes
 *   'auto' and tracks the phone's setting live.
 *
 *   useTheme() -> { colors, scheme, preference, setPreference }
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { palettes } from '@/theme';

const STORAGE_KEY = 'appearance';
export const APPEARANCE_OPTIONS = ['system', 'light', 'dark'];

const ThemeContext = createContext(null);

/**
 * Apply a preference to the native appearance. react-native-web has no
 * setColorScheme, so on web this is a no-op and the palette alone follows
 * the preference (see `scheme` in AppThemeProvider).
 * @param {'system'|'light'|'dark'} preference
 */
function applyPreference(preference) {
  if (typeof Appearance.setColorScheme !== 'function') return;
  Appearance.setColorScheme(preference === 'system' ? 'auto' : preference);
}

/** Provides the active palette and the saved appearance preference. */
export function AppThemeProvider({ children }) {
  const [preference, setPreferenceState] = useState('system');
  const [ready, setReady] = useState(false);
  const systemScheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const scheme = preference === 'system' ? systemScheme : preference;

  // Restore the saved choice before first paint so the app never flashes.
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        const pref = APPEARANCE_OPTIONS.includes(saved) ? saved : 'system';
        applyPreference(pref);
        setPreferenceState(pref);
      })
      .finally(() => setReady(true));
  }, []);

  /** Change and persist the appearance. */
  const setPreference = useCallback((pref) => {
    applyPreference(pref);
    setPreferenceState(pref);
    AsyncStorage.setItem(STORAGE_KEY, pref).catch(() => {});
  }, []);

  const value = useMemo(
    () => ({ colors: palettes[scheme], scheme, preference, setPreference }),
    [scheme, preference, setPreference]
  );

  if (!ready) return null;
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Read the theme; must be used under AppThemeProvider. */
export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside AppThemeProvider');
  return ctx;
}
