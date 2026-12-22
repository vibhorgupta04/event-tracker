/**
 * Reset password (route: /reset-password?token=…)
 *
 *   Where the link in the "forgot password" email lands (a URL on web).
 *     1. GET /auth/password/check tells whether the link is still good, so an
 *        expired or used link says so before anything is typed.
 *     2. The user enters a new password twice; POST /auth/password/reset
 *        uses the link, saves it and signs in, then the app opens on Events.
 *   Accounts made before passwords existed set their first one here.
 *
 *   Outside the signed-in/out guards, so it works whichever state the browser
 *   is in. The link is only used by the final POST, so checking it (or a
 *   mail scanner opening it) does not burn it.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { FormScreen } from '@/components/screen';
import { api } from '@/lib/api';
import { font, radius, spacing } from '@/theme';

const MIN_PASSWORD = 8; // matches the API (utils/password.js)

export default function ResetPassword() {
  const { token } = useLocalSearchParams();
  const { colors } = useTheme();
  const { signIn, ready } = useAuth();

  const [email, setEmail] = useState(''); // set once the link checks out
  const [linkError, setLinkError] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Check the link as soon as the page opens.
  useEffect(() => {
    if (!ready) return undefined;
    let active = true;
    (async () => {
      try {
        if (!token) throw new Error('This link is incomplete. Please use the link from your email.');
        const res = await api.get(`/auth/password/check?token=${encodeURIComponent(token)}`);
        if (active) setEmail(res.email);
      } catch (err) {
        if (active) setLinkError(err.message);
      }
    })();
    return () => {
      active = false;
    };
  }, [ready, token]);

  /** Save the new password; on success the root guard swaps to the app. */
  const save = async () => {
    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters`);
      return;
    }
    if (password !== confirm) {
      setError('The passwords do not match');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const res = await api.post('/auth/password/reset', { token, password });
      await signIn(res.token, res.user);
      router.replace('/');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  if (linkError) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <View style={[styles.icon, { backgroundColor: colors.dangerSoft }]}>
          <Ionicons name="link-outline" size={28} color={colors.danger} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>Can&apos;t reset your password</Text>
        <Text style={[styles.text, { color: colors.textMuted }]}>{linkError}</Text>
        <Button title="Back to sign in" variant="secondary" onPress={() => router.replace('/sign-in')} compact />
      </View>
    );
  }

  if (!email) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <FormScreen contentStyle={styles.content}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Choose a new password</Text>
        <Text style={[styles.text, { color: colors.textMuted }]}>
          For <Text style={{ color: colors.text, fontWeight: '600' }}>{email}</Text>
        </Text>
      </View>

      <TextField
        label="New password"
        value={password}
        onChangeText={setPassword}
        placeholder={`At least ${MIN_PASSWORD} characters`}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        maxLength={128}
        autoFocus
      />
      <TextField
        label="Confirm password"
        value={confirm}
        onChangeText={setConfirm}
        placeholder="Type it again"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        maxLength={128}
        returnKeyType="go"
        onSubmitEditing={save}
      />

      {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

      <Button title="Save password" onPress={save} loading={busy} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.xxl * 1.5 },
  header: { gap: spacing.xs },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  icon: { width: 64, height: 64, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: font.heading, fontWeight: '700' },
  text: { fontSize: font.body, lineHeight: 21 },
  error: { fontSize: font.small, textAlign: 'center' },
});
