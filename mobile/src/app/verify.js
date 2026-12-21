/**
 * Reset password (route: /verify?method&value&devCode)
 *
 *   "Forgot password": enter the 6-digit code that was emailed and a new
 *   password. POST /auth/otp/verify checks the code, saves the password and
 *   starts the session. Accounts made before passwords existed set their
 *   first one here. "Resend" unlocks after 30 seconds, matching the server's
 *   throttle. In development the API returns the code and it is shown here,
 *   so this works without an email provider. Opened without an email (typed
 *   URL, restored tab), it goes back to /sign-in, since there is no code.
 *   New accounts use /sign-up instead.
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { FormScreen } from '@/components/screen';
import { api } from '@/lib/api';
import { font, radius, spacing } from '@/theme';

const RESEND_SECONDS = 30;
const MIN_PASSWORD = 8; // matches the API (utils/password.js)

export default function Verify() {
  const { colors } = useTheme();
  const { signIn } = useAuth();
  const params = useLocalSearchParams();
  const method = params.method === 'phone' ? 'phone' : 'email';

  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [devCode, setDevCode] = useState(params.devCode || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(RESEND_SECONDS);

  // Countdown until "Resend" is allowed.
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  // No email to verify: nothing to do here, start over.
  if (!params.value) return <Redirect href="/sign-in" />;

  /** Verify the code and save the new password; the root guard then swaps to the app. */
  const verify = async () => {
    if (code.length !== 6) {
      setError('Enter the 6-digit code');
      return;
    }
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
      const res = await api.post('/auth/otp/verify', { [method]: params.value, code, password });
      await signIn(res.token, res.user);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  /** Ask for a fresh code. */
  const resend = async () => {
    setError('');
    try {
      const res = await api.post('/auth/otp/request', { [method]: params.value, existing: true });
      setDevCode(res.devCode || '');
      setCode('');
      setWait(RESEND_SECONDS);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <FormScreen>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Choose a new password</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          Enter the code sent to <Text style={{ color: colors.text, fontWeight: '600' }}>{params.value}</Text>
        </Text>
      </View>

      {devCode ? (
        <View style={[styles.devBox, { backgroundColor: colors.primarySoft }]}>
          <Text style={[styles.devText, { color: colors.primary }]}>Dev mode code: {devCode}</Text>
        </View>
      ) : null}

      <TextField
        value={code}
        onChangeText={(t) => {
          setCode(t.replace(/\D/g, '').slice(0, 6));
          setError('');
        }}
        placeholder="••••••"
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        autoFocus
        maxLength={6}
        style={styles.codeWrap}
      />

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
        onSubmitEditing={verify}
      />

      {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

      <Button title="Save password" onPress={verify} loading={busy} />

      <Pressable onPress={wait > 0 ? undefined : resend} style={styles.resend} hitSlop={8}>
        <Text style={[styles.resendText, { color: wait > 0 ? colors.textFaint : colors.primary }]}>
          {wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}
        </Text>
      </Pressable>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs },
  title: { fontSize: font.heading, fontWeight: '700' },
  subtitle: { fontSize: font.body },
  devBox: { padding: spacing.md, borderRadius: radius.md },
  devText: { fontSize: font.small, fontWeight: '600', textAlign: 'center' },
  codeWrap: { marginTop: spacing.sm },
  error: { fontSize: font.small, textAlign: 'center' },
  resend: { alignSelf: 'center', padding: spacing.sm },
  resendText: { fontSize: font.body, fontWeight: '500' },
});
