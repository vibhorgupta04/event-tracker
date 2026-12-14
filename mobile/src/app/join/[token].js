/**
 * Join by invite link (route: /join/:token)
 *
 *   Where a shareable invite link lands (a deep link on native, a URL on web).
 *   This screen sits outside the signed-in/out guards so it works either way:
 *
 *     signed in   -> POST /events/join and open the event
 *     signed out  -> remember the token (lib/pending-join) and send them to
 *                    sign in; the Events screen finishes the join afterwards
 *
 *   The server adds the person the moment they join, exactly like accepting an
 *   emailed invite; a revoked link answers that it is no longer valid.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { Button } from '@/components/button';
import { api } from '@/lib/api';
import { setPendingJoin } from '@/lib/pending-join';
import { font, radius, spacing } from '@/theme';

export default function JoinByLink() {
  const { token } = useLocalSearchParams();
  const { colors } = useTheme();
  const { user, ready } = useAuth();
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(true);

  useEffect(() => {
    if (!ready) return;

    // Not signed in: keep the token and go sign in; Events finishes the join.
    if (!user) {
      setPendingJoin(token);
      router.replace('/sign-in');
      return;
    }

    let active = true;
    (async () => {
      try {
        const { eventId } = await api.post('/events/join', { token });
        if (active) router.replace(`/event/${eventId}`);
      } catch (err) {
        if (active) {
          setError(err.message);
          setJoining(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [ready, user, token]);

  return (
    <View style={[styles.center, { backgroundColor: colors.background }]}>
      {joining ? (
        <>
          <ActivityIndicator color={colors.primary} />
          <Text style={[styles.text, { color: colors.textMuted }]}>Joining the event…</Text>
        </>
      ) : (
        <>
          <View style={[styles.icon, { backgroundColor: colors.dangerSoft }]}>
            <Ionicons name="link-outline" size={28} color={colors.danger} />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>Can&apos;t join this event</Text>
          <Text style={[styles.text, { color: colors.textMuted }]}>{error}</Text>
          <Button title="Go to my events" variant="secondary" onPress={() => router.replace('/')} compact />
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
