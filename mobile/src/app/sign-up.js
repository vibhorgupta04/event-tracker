/**
 * Create account (route: /sign-up)
 *
 *   Two steps on one screen:
 *     details   full name, email, mobile number, password + confirm.
 *               POST /auth/signup checks them all and emails a 6-digit code.
 *     code      enter the code: POST /auth/signup/verify creates the account
 *               and signs in. "Resend" posts the same details again.
 *
 *   The details stay in this screen's state (never in the URL), which is why
 *   the code step is not a separate route. In development the API returns
 *   the code and it is shown, so this works without an email provider.
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { FormScreen } from '@/components/screen';
import { api } from '@/lib/api';
import { font, radius, spacing } from '@/theme';

const RESEND_SECONDS = 30;
const MIN_PASSWORD = 8; // matches the API (utils/password.js)

export default function SignUp() {
  const { colors } = useTheme();
  const { signIn } = useAuth();

  const [step, setStep] = useState('details'); // details | code
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  // Countdown until "Resend" is allowed (the server's throttle).
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  /**
   * Check the form locally so most mistakes show without a round trip.
   * @returns {Record<string, string>}  field -> message; empty when valid
   */
  const validate = () => {
    const e = {};
    if (!name.trim()) e.name = 'Enter your full name';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) e.email = 'Enter a valid email address';
    if (!/^\+?\d{8,15}$/.test(mobile.replace(/[\s\-()]/g, ''))) e.mobile = 'Enter a valid mobile number';
    if (password.length < MIN_PASSWORD) e.password = `Password must be at least ${MIN_PASSWORD} characters`;
    else if (password !== confirm) e.confirm = 'The passwords do not match';
    return e;
  };

  /** Send the details; the server checks them again and emails the code. */
  const submit = async () => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const res = await api.post('/auth/signup', { name: name.trim(), email: email.trim(), mobile: mobile.trim(), password });
      setDevCode(res.devCode || '');
      setCode('');
      setWait(RESEND_SECONDS);
      setStep('code');
    } catch (err) {
      // Point the server's message at the field it is about.
      const msg = err.message;
      if (/mobile/i.test(msg)) setErrors({ mobile: msg });
      else if (/email|account/i.test(msg)) setErrors({ email: msg });
      else if (/password/i.test(msg)) setErrors({ password: msg });
      else setErrors({ form: msg });
    } finally {
      setBusy(false);
    }
  };

  /** Check the code; on success the root guard swaps to the app. */
  const verify = async () => {
    if (code.length !== 6) {
      setErrors({ code: 'Enter the 6-digit code' });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const res = await api.post('/auth/signup/verify', { email: email.trim(), code });
      await signIn(res.token, res.user);
    } catch (err) {
      setErrors({ code: err.message });
      setBusy(false);
    }
  };

  /** Back to the form, e.g. to fix a typo in the email. */
  const editDetails = () => {
    setStep('details');
    setErrors({});
  };

  if (step === 'code') {
    return (
      <FormScreen>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Verify your email</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            We sent a 6-digit code to <Text style={{ color: colors.text, fontWeight: '600' }}>{email.trim()}</Text>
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
            setErrors({});
          }}
          placeholder="••••••"
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          autoFocus
          maxLength={6}
          returnKeyType="go"
          onSubmitEditing={verify}
          error={errors.code}
        />

        <Button title="Create account" onPress={verify} loading={busy} />

        <View style={styles.row}>
          <Pressable onPress={wait > 0 || busy ? undefined : submit} hitSlop={8}>
            <Text style={[styles.link, { color: wait > 0 ? colors.textFaint : colors.primary }]}>
              {wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}
            </Text>
          </Pressable>
          <Pressable onPress={editDetails} hitSlop={8}>
            <Text style={[styles.link, { color: colors.primary }]}>Change details</Text>
          </Pressable>
        </View>
      </FormScreen>
    );
  }

  return (
    <FormScreen>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Create your account</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>{"Fill in your details. We'll email you a code to verify your address."}</Text>
      </View>

      <TextField
        label="Full name"
        value={name}
        onChangeText={setName}
        placeholder="Your full name"
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        maxLength={80}
        error={errors.name}
      />
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        error={errors.email}
      />
      <TextField
        label="Mobile number"
        value={mobile}
        onChangeText={setMobile}
        placeholder="+91 98765 43210"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        maxLength={20}
        error={errors.mobile}
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        placeholder={`At least ${MIN_PASSWORD} characters`}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        maxLength={128}
        error={errors.password}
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
        onSubmitEditing={submit}
        error={errors.confirm}
      />

      {errors.form ? <Text style={[styles.error, { color: colors.danger }]}>{errors.form}</Text> : null}

      <Button title="Continue" onPress={submit} loading={busy} />

      <View style={styles.footer}>
        <Text style={[styles.footnote, { color: colors.textMuted }]}>Already have an account?</Text>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/sign-in'))} hitSlop={8} accessibilityRole="button">
          <Text style={[styles.link, { color: colors.primary }]}>Sign in</Text>
        </Pressable>
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs },
  title: { fontSize: font.heading, fontWeight: '700' },
  subtitle: { fontSize: font.body, lineHeight: 21 },
  devBox: { padding: spacing.md, borderRadius: radius.md },
  devText: { fontSize: font.small, fontWeight: '600', textAlign: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.sm },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.xs + 2 },
  footnote: { fontSize: font.body },
  link: { fontSize: font.body, fontWeight: '600' },
  error: { fontSize: font.small, textAlign: 'center' },
});
