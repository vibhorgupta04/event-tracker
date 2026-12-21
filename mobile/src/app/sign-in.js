/**
 * Sign in (route: /sign-in)
 *
 *   Choose email or mobile, enter it, and we send a 6-digit code
 *   (POST /auth/otp/request). New and returning users use the same flow;
 *   the verify screen asks new users for their name.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { FormScreen } from '@/components/screen';
import { api } from '@/lib/api';
import { font, radius, spacing } from '@/theme';

const METHODS = [
  // Email first: it is the method that works in production (mobile codes
  // need an SMS provider, which is not wired in yet).
  { key: 'email', label: 'Email', icon: 'mail-outline' },
  { key: 'phone', label: 'Mobile', icon: 'call-outline' },
];

export default function SignIn() {
  const { colors } = useTheme();
  const [method, setMethod] = useState('email');
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  /** Request a code and move to the verify screen. */
  const send = async () => {
    const trimmed = value.trim();
    if (!trimmed) {
      setError(method === 'email' ? 'Enter your email' : 'Enter your mobile number');
      return;
    }
    setError('');
    setSending(true);
    try {
      const res = await api.post('/auth/otp/request', { [method]: trimmed });
      router.push({
        pathname: '/verify',
        params: { method, value: trimmed, isNew: res.isNew ? '1' : '0', devCode: res.devCode || '' },
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.background }]}>
      <FormScreen contentStyle={styles.content}>
        <View style={styles.hero}>
          <View style={[styles.logo, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="wallet-outline" size={26} color={colors.primary} />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>Event Expenses</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            Track who spent what on every event, and what it cost in total.
          </Text>
        </View>

        <View style={[styles.segment, { backgroundColor: colors.surfaceAlt }]}>
          {METHODS.map((m) => {
            const active = m.key === method;
            return (
              <Pressable
                key={m.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setMethod(m.key);
                  setValue('');
                  setError('');
                }}
                style={[styles.segmentItem, active && { backgroundColor: colors.surface }]}
              >
                <Ionicons name={m.icon} size={16} color={active ? colors.text : colors.textMuted} />
                <Text style={[styles.segmentText, { color: active ? colors.text : colors.textMuted }]}>{m.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {method === 'email' ? (
          <TextField
            key="email"
            label="Email"
            value={value}
            onChangeText={setValue}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="go"
            onSubmitEditing={send}
            error={error}
          />
        ) : (
          <TextField
            key="phone"
            label="Mobile number"
            value={value}
            onChangeText={setValue}
            placeholder="+91 98765 43210"
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            returnKeyType="go"
            onSubmitEditing={send}
            error={error}
          />
        )}

        <Button title="Continue" onPress={send} loading={sending} />
        <Text style={[styles.footnote, { color: colors.textFaint }]}>{"We'll send you a 6-digit code. No password needed."}</Text>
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
  segment: { flexDirection: 'row', borderRadius: radius.md, padding: 4 },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
  },
  segmentText: { fontSize: font.body, fontWeight: '600' },
  footnote: { fontSize: font.small, textAlign: 'center' },
});
