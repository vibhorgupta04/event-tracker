/**
 * Root layout:
 *
 *   Providers (appearance, session) wrap one native Stack. Screens are split
 *   into two guarded groups with Stack.Protected:
 *
 *     signed out   sign-in, sign-up
 *     signed in    (tabs) [Events, Friends, Account], invites, event/*, expense/*, profile, appearance
 *
 *   join/:token (an invite link), verify-email and reset-password (the links
 *   in emails) sit outside both guards so they work whether or not the
 *   visitor is signed in.
 *
 *   Signing in or out flips the guards. Each group names where a blocked
 *   visit goes (redirectTo): signed-out visitors to /sign-in, signed-in
 *   users to / (Events). Without it the router falls back to the stack's
 *   anchor, which on web could land on a screen that needs state it does not have.
 */
import { StatusBar } from 'expo-status-bar';
import { Stack, ThemeProvider, DarkTheme, DefaultTheme } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { AppThemeProvider, useTheme } from '@/context/theme';
import { AuthProvider, useAuth } from '@/context/auth';
import { AlertHost } from '@/components/alert-host';
import { HeaderBack } from '@/components/header-buttons';

/**
 * On web, replaces the browser's default focus outline (the stray white line
 * that appears on tap) with a tidy, theme-matched ring that shows only for
 * keyboard users. Mouse/touch taps get no outline; keyboard navigation still
 * gets a clear, accessible focus indicator. No-op on native.
 * @param {{ ring: string }} props  the colour of the keyboard focus ring
 */
function WebFocusStyles({ ring }) {
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const el = document.createElement('style');
    el.setAttribute('data-app', 'focus');
    el.textContent = `
      * { outline: none; -webkit-tap-highlight-color: transparent; }
      :focus:not(:focus-visible) { outline: none; }
      :focus-visible { outline: 2px solid ${ring}; outline-offset: 2px; border-radius: 6px; }
    `;
    document.head.appendChild(el);
    return () => el.remove();
  }, [ring]);
  return null;
}

/**
 * On web, keeps the app in a centred, phone-width column with hairline
 * edges so it reads cleanly on a wide window. Native renders children as-is.
 * @param {{ children: React.ReactNode }} props
 */
function Frame({ children }) {
  const { colors } = useTheme();
  if (Platform.OS !== 'web') return children;
  return (
    <View style={[styles.outer, { backgroundColor: colors.background }]}>
      <View style={[styles.column, { borderColor: colors.border }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  // On web the frame is fixed to all four window edges, so it always matches the
  // visible viewport at any width or height (including mobile browser toolbars).
  outer: { flex: 1, alignItems: 'center', ...(Platform.OS === 'web' ? { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' } : null) },
  column: { flex: 1, width: '100%', maxWidth: 480, borderLeftWidth: 1, borderRightWidth: 1 },
});

/** The navigator, once the session has been restored. */
function RootStack() {
  const { colors, scheme } = useTheme();
  const { user, ready } = useAuth();

  // Feed our palette to React Navigation so headers and tab bar match.
  const navTheme = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.primary,
        background: colors.background,
        card: colors.background,
        text: colors.text,
        border: colors.border,
      },
    };
  }, [scheme, colors]);

  if (!ready) return null;

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <WebFocusStyles ring={colors.primary} />
      <Frame>
      <Stack
        screenOptions={({ navigation }) => ({
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: colors.background },
          // One back button everywhere. When the screen is first in the stack
          // (e.g. after a web refresh) it goes to Events instead.
          headerLeft: () => <HeaderBack canGoBack={(navigation.getState()?.index ?? 0) > 0} />,
        })}
      >
        <Stack.Protected guard={!user} redirectTo="/">
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
          <Stack.Screen name="sign-up" options={{ title: '' }} />
          <Stack.Screen name="verify" options={{ title: '' }} />
        </Stack.Protected>

        <Stack.Protected guard={!!user} redirectTo="/sign-in">
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="invites" options={{ title: 'Invites' }} />
          <Stack.Screen name="event/new"options={{ title: 'New event', presentation: 'modal' }} />
          <Stack.Screen name="event/[id]/index" options={{ title: '' }} />
          <Stack.Screen name="event/[id]/edit" options={{ title: 'Edit event' }} />
          <Stack.Screen name="event/[id]/people" options={{ title: 'People' }} />
          <Stack.Screen name="event/[id]/member/[personId]" options={{ title: 'Member settings' }} />
          <Stack.Screen name="event/[id]/settings" options={{ title: 'Event settings' }} />
          <Stack.Screen name="expense/new" options={{ title: 'Add expense', presentation: 'modal' }} />
          <Stack.Screen name="expense/[id]/index" options={{ title: 'Expense' }} />
          <Stack.Screen name="expense/[id]/edit" options={{ title: 'Edit expense' }} />
          <Stack.Screen name="profile" options={{ title: 'Profile' }} />
          <Stack.Screen name="appearance" options={{ title: 'Appearance' }} />
        </Stack.Protected>

        {/* Reachable signed in or out: the invite link captures the token even
            when the visitor still needs to sign in. */}
        <Stack.Screen name="join/[token]" options={{ title: '', headerBackVisible: false, headerLeft: undefined }} />
        <Stack.Screen name="verify-email" options={{ headerShown: false }} />
        <Stack.Screen name="reset-password" options={{ headerShown: false }} />
      </Stack>
      </Frame>
      <AlertHost />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <AppThemeProvider>
      <AuthProvider>
        <RootStack />
      </AuthProvider>
    </AppThemeProvider>
  );
}
