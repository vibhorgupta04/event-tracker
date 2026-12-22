/**
 * Create account (route: /sign-up)
 *
 *   Two steps on one screen:
 *     details   full name, email, mobile number, password + confirm.
 *               POST /auth/signup checks them all and emails a verify link.
 *     email     "check your email". Opening the link lands on /verify-email,
 *               which creates the account and signs in. "Resend" posts the
 *               same details again.
 *
 *   The details stay in this screen's state (never in the URL), which is why
 *   the email step is not a separate route. In development the API returns
 *   the link and it is shown, so this works without an email provider.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '@/context/theme';
import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { CheckEmail } from '@/components/check-email';
import { FormScreen } from '@/components/screen';
import { api } from '@/lib/api';
import { font, spacing } from '@/theme';

const MIN_PASSWORD = 8; // matches the API (utils/password.js)

export default function SignUp() {
  const { colors } = useTheme();

  const [step, setStep] = useState('details'); // details | email
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [devLink, setDevLink] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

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

  /** Post the details; the server checks them again and emails the link. */
  const send = async () => {
    const res = await api.post('/auth/signup', { name: name.trim(), email: email.trim(), mobile: mobile.trim(), password });
    setDevLink(res.devLink || '');
  };

  /** Validate the form, send it, and move to "check your email". */
  const submit = async () => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await send();
      setStep('email');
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

  /** Back to the form, e.g. to fix a typo in the email. */
  const editDetails = () => {
    setStep('details');
    setErrors({});
  };

  if (step === 'email') {
    return (
      <FormScreen>
        <CheckEmail
          title="Verify your email"
          email={email.trim()}
          devLink={devLink}
          onResend={send}
          onBack={editDetails}
          backLabel="Change details"
        />
      </FormScreen>
    );
  }

  return (
    <FormScreen>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Create your account</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>{"Fill in your details. We'll email you a link to verify your address."}</Text>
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
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.xs + 2 },
  footnote: { fontSize: font.body },
  link: { fontSize: font.body, fontWeight: '600' },
  error: { fontSize: font.small, textAlign: 'center' },
});
