/**
 * Enter code (route: /verify?method&value&isNew&devCode)
 *
 *   Checks the 6-digit code (POST /auth/otp/verify) and starts the session.
 *   New users also enter their name here. "Resend" unlocks after 30 seconds,
 *   matching the server's throttle. In development the API returns the code
 *   and it is shown here so you can sign in without an SMS/email provider.
 *   Opened without a number/email (typed URL, restored tab), it goes back
 *   to /sign-in, since there is no code to check.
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

export default function Verify() {
  const { colors } = useTheme();
  const { signIn } = useAuth();
  const params = useLocalSearchParams();
  const method = params.method === 'email' ? 'email' : 'phone';
  const isNew = params.isNew === '1';

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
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

  // No number/email to verify: nothing to do here, start over.
  if (!params.value) return <Redirect href="/sign-in" />;

  /** Verify the code; on success the root guard swaps to the app. */
  const verify = async () => {
    if (code.length !== 6) {
      setError('Enter the 6-digit code');
      return;
    }
    if (isNew && !name.trim()) {
      setError('Tell us your name');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const res = await api.post('/auth/otp/verify', { [method]: params.value, code, name: name.trim() || undefined });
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
      const res = await api.post('/auth/otp/request', { [method]: params.value });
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
        <Text style={[styles.title, { color: colors.text }]}>Enter the code</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          Sent to <Text style={{ color: colors.text, fontWeight: '600' }}>{params.value}</Text>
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

      {isNew ? (
        <TextField
          label="Your name"
          value={name}
          onChangeText={setName}
          placeholder="How should we call you?"
          autoCapitalize="words"
          maxLength={80}
        />
      ) : null}

      {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

      <Button title={isNew ? 'Create account' : 'Sign in'} onPress={verify} loading={busy} />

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
