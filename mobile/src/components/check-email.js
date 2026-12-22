/**
 * "Check your email" panel:
 *
 *   <CheckEmail title email devLink onResend onBack backLabel />
 *
 *   Shown after a link was emailed (sign-up verification, password reset).
 *   "Resend" unlocks after 30 seconds, matching the server's throttle, and
 *   calls `onResend` (which should throw to show its message here). In
 *   development the API returns the link as `devLink`; it is shown as a
 *   button that opens the page inside the app, so this works without an
 *   email provider.
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { Button } from '@/components/button';
import { font, radius, spacing } from '@/theme';

const RESEND_SECONDS = 30;

/**
 * @param {{ title: string, email: string, devLink?: string, onResend: () => Promise<void>,
 *           onBack: () => void, backLabel: string }} props
 */
export function CheckEmail({ title, email, devLink, onResend, onBack, backLabel }) {
  const { colors } = useTheme();
  const [wait, setWait] = useState(RESEND_SECONDS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Countdown until "Resend" is allowed.
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  /** Ask for a fresh link and restart the countdown. */
  const resend = async () => {
    setError('');
    setBusy(true);
    try {
      await onResend();
      setWait(RESEND_SECONDS);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  /** Open the dev link inside the app (drops the host, keeps path and token). */
  const openDevLink = () => router.push(devLink.replace(/^https?:\/\/[^/]+/, ''));

  return (
    <>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="mail-outline" size={28} color={colors.primary} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          We sent a link to <Text style={{ color: colors.text, fontWeight: '600' }}>{email}</Text>. Open it to continue. If you
          don&apos;t see it, check your spam folder.
        </Text>
      </View>

      {devLink ? (
        <View style={[styles.devBox, { backgroundColor: colors.primarySoft }]}>
          <Text style={[styles.devText, { color: colors.primary }]}>Dev mode: no email is sent</Text>
          <Button title="Open the link" variant="secondary" onPress={openDevLink} compact />
        </View>
      ) : null}

      {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

      <View style={styles.row}>
        <Pressable onPress={wait > 0 || busy ? undefined : resend} hitSlop={8} accessibilityRole="button">
          <Text style={[styles.link, { color: wait > 0 ? colors.textFaint : colors.primary }]}>
            {wait > 0 ? `Resend link in ${wait}s` : 'Resend link'}
          </Text>
        </Pressable>
        <Pressable onPress={onBack} hitSlop={8} accessibilityRole="button">
          <Text style={[styles.link, { color: colors.primary }]}>{backLabel}</Text>
        </Pressable>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: spacing.md },
  icon: { width: 64, height: 64, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: font.heading, fontWeight: '700' },
  subtitle: { fontSize: font.body, lineHeight: 21, textAlign: 'center' },
  devBox: { padding: spacing.md, borderRadius: radius.md, gap: spacing.sm },
  devText: { fontSize: font.small, fontWeight: '600', textAlign: 'center' },
  error: { fontSize: font.small, textAlign: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.sm },
  link: { fontSize: font.body, fontWeight: '600' },
});
