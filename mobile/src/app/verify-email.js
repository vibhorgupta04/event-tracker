/**
 * Verify email (route: /verify-email?token=…)
 *
 *   Where the link in the sign-up email lands (a URL on web). POST
 *   /auth/signup/verify uses the link, creates the account and signs in, then
 *   the app opens on Events. A link that is expired or already used says so
 *   and points back to sign-in / sign-up.
 *
 *   Outside the signed-in/out guards, so it works whichever state the browser
 *   is in. The request is sent once per visit (a ref guards against the effect
 *   running twice), since a link works only once.
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { Button } from '@/components/button';
import { api } from '@/lib/api';
import { font, radius, spacing } from '@/theme';

export default function VerifyEmail() {
  const { token } = useLocalSearchParams();
  const { colors } = useTheme();
  const { signIn, ready } = useAuth();
  const [error, setError] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;

    (async () => {
      try {
        if (!token) throw new Error('This link is incomplete. Please use the link from your email.');
        const res = await api.post('/auth/signup/verify', { token });
        await signIn(res.token, res.user);
        router.replace('/');
      } catch (err) {
        setError(err.message);
      }
    })();
  }, [ready, token, signIn]);

  return (
    <View style={[styles.center, { backgroundColor: colors.background }]}>
      {error ? (
        <>
          <View style={[styles.icon, { backgroundColor: colors.dangerSoft }]}>
            <Ionicons name="link-outline" size={28} color={colors.danger} />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>Couldn&apos;t verify your email</Text>
          <Text style={[styles.text, { color: colors.textMuted }]}>{error}</Text>
          <Button title="Back to sign in" variant="secondary" onPress={() => router.replace('/sign-in')} compact />
        </>
      ) : (
        <>
          <ActivityIndicator color={colors.primary} />
          <Text style={[styles.text, { color: colors.textMuted }]}>Verifying your email…</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  icon: { width: 64, height: 64, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: font.title, fontWeight: '600' },
  text: { fontSize: font.body, textAlign: 'center', lineHeight: 21 },
});
