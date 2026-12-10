/**
 * Root layout:
 *
 *   Providers (appearance, session) wrap one native Stack. Screens are split
 *   into two guarded groups with Stack.Protected:
 *
 *     signed out   sign-in, verify
 *     signed in    (tabs) [Events, Account], event/*, expense/*, profile, appearance
 *
 *   Signing in or out flips the guards. Each group names where a blocked
 *   visit goes (redirectTo): signed-out visitors to /sign-in, signed-in
 *   users to / (Events). Without it the router falls back to the stack's
 *   anchor, which on web could land on /verify with no code request.
 */
import { StatusBar } from 'expo-status-bar';
import { Stack, ThemeProvider, DarkTheme, DefaultTheme } from 'expo-router';
import { useMemo } from 'react';
import { AppThemeProvider, useTheme } from '@/context/theme';
import { AuthProvider, useAuth } from '@/context/auth';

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
      <Stack
        screenOptions={{
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Protected guard={!user} redirectTo="/">
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
          <Stack.Screen name="verify" options={{ title: '' }} />
        </Stack.Protected>

        <Stack.Protected guard={!!user} redirectTo="/sign-in">
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="event/new" options={{ title: 'New event', presentation: 'modal' }} />
          <Stack.Screen name="event/[id]/index" options={{ title: '' }} />
          <Stack.Screen name="event/[id]/edit" options={{ title: 'Edit event' }} />
          <Stack.Screen name="event/[id]/people" options={{ title: 'People' }} />
          <Stack.Screen name="expense/new" options={{ title: 'Add expense', presentation: 'modal' }} />
          <Stack.Screen name="expense/[id]/index" options={{ title: 'Expense' }} />
          <Stack.Screen name="expense/[id]/edit" options={{ title: 'Edit expense' }} />
          <Stack.Screen name="profile" options={{ title: 'Profile' }} />
          <Stack.Screen name="appearance" options={{ title: 'Appearance' }} />
        </Stack.Protected>
      </Stack>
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
