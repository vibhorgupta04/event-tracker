/**
 * Sign in (route: /sign-in)
 *
 *   Two views on one screen:
 *     signin   email or mobile number + password (POST /auth/login)
 *     reset    "forgot password": a reset link is emailed (POST
 *              /auth/password/forgot, existing accounts only). Opening it
 *              lands on /reset-password, which asks for a new password.
 *              Accounts made before passwords existed use this to set
 *              their first one.
 *   "Create an account" opens /sign-up.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { CheckEmail } from '@/components/check-email';
import { FormScreen } from '@/components/screen';
import { api } from '@/lib/api';
import { font, radius, spacing } from '@/theme';

/** Treat anything with an @ as an email, everything else as a mobile number. */
const loginBody = (text) => (text.includes('@') ? { email: text.trim() } : { phone: text.trim() });

export default function SignIn() {
  const { colors } = useTheme();
  const { signIn } = useAuth();
  const [view, setView] = useState('signin'); // signin | reset
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false); // reset link emailed
  const [devLink, setDevLink] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  /** Switch view, carrying a typed email across so it need not be retyped. */
  const go = (next) => {
    if (next !== 'signin' && login.includes('@')) setEmail(login.trim());
    setView(next);
    setSent(false);
    setError('');
  };

  /** Password sign-in; on success the root guard swaps to the app. */
  const signInWithPassword = async () => {
    if (!login.trim() || !password) {
      setError('Enter your email or mobile number and your password');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const res = await api.post('/auth/login', { ...loginBody(login), password });
      await signIn(res.token, res.user);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  /** Post the email; the server mails the reset link. */
  const requestLink = async () => {
    const res = await api.post('/auth/password/forgot', { email: email.trim() });
    setDevLink(res.devLink || '');
  };

  /** Email a reset link and show "check your email". */
  const sendLink = async () => {
    if (!email.trim()) {
      setError('Enter your email');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await requestLink();
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const link = (label, onPress) => (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button">
      <Text style={[styles.link, { color: colors.primary }]}>{label}</Text>
    </Pressable>
  );

  if (view === 'reset' && sent) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: colors.background }]}>
        <FormScreen contentStyle={styles.content}>
          <CheckEmail
            title="Check your email"
            email={email.trim()}
            devLink={devLink}
            onResend={requestLink}
            onBack={() => go('signin')}
            backLabel="Back to sign in"
          />
        </FormScreen>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.background }]}>
      <FormScreen contentStyle={styles.content}>
        <View style={styles.hero}>
          <View style={[styles.logo, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="wallet-outline" size={26} color={colors.primary} />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>{view === 'signin' ? 'Event Expenses' : 'Reset your password'}</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            {view === 'signin'
              ? 'Track who spent what on every event, and what it cost in total.'
              : "We'll email you a link where you can choose a new password."}
          </Text>
        </View>

        {view === 'signin' ? (
          <>
            <View style={styles.fields}>
              <TextField
                key="login"
                label="Email or mobile number"
                value={login}
                onChangeText={setLogin}
                placeholder="you@example.com or +91 98765 43210"
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="username"
                textContentType="username"
                returnKeyType="next"
              />
              <TextField
                key="password"
                label="Password"
                value={password}
                onChangeText={setPassword}
                placeholder="Your password"
                secureTextEntry
                autoCapitalize="none"
                autoComplete="current-password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={signInWithPassword}
                error={error}
              />
              <View style={styles.forgot}>{link('Forgot password?', () => go('reset'))}</View>
            </View>
            <Button title="Sign in" onPress={signInWithPassword} loading={busy} />
            <View style={styles.footer}>
              <Text style={[styles.footnote, { color: colors.textMuted }]}>New here?</Text>
              {link('Create an account', () => {
                setError('');
                router.push('/sign-up');
              })}
            </View>
          </>
        ) : (
          <>
            <TextField
              key="email"
              label="Email"
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="go"
              onSubmitEditing={sendLink}
              error={error}
            />
            <Button title="Send reset link" onPress={sendLink} loading={busy} />
            <View style={styles.footer}>
              {link('Back to sign in', () => go('signin'))}
            </View>
          </>
        )}
      </FormScreen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingTop: spacing.xxl * 1.5, gap: spacing.xl },
  hero: { alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  logo: { width: 52, height: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: font.heading, fontWeight: '600' },
  subtitle: { fontSize: font.body, textAlign: 'center', lineHeight: 21, paddingHorizontal: spacing.lg },
  fields: { gap: spacing.md },
  forgot: { alignItems: 'flex-end' },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.xs + 2 },
  footnote: { fontSize: font.body },
  link: { fontSize: font.body, fontWeight: '600' },
});
