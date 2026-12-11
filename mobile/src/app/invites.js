/**
 * Invites (route: /invites)
 *
 *   Events other people invited me to (GET /invites), newest first. Accept
 *   (POST /invites/:id/accept) adds me to the event and opens it; Decline
 *   (POST /invites/:id/decline) turns it down. Nothing of the event is shown
 *   until I accept.
 */
import { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '@/context/theme';
import { useRequest } from '@/hooks/use-request';
import { Button } from '@/components/button';
import { Card, EmptyState } from '@/components/bits';
import { CenteredState } from '@/components/screen';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { font, spacing } from '@/theme';

/**
 * One invite with its two answers.
 * @param {{ invite: object, busy: boolean, onAccept: () => void, onDecline: () => void }} props
 */
function InviteCard({ invite, busy, onAccept, onDecline }) {
  const { colors } = useTheme();
  return (
    <Card style={styles.card}>
      <Text style={[styles.title, { color: colors.text }]}>{invite.eventName}</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]}>
        {invite.invitedBy} invited you to join{invite.eventDate ? ` · ${formatDate(invite.eventDate)}` : ''}
      </Text>
      <View style={styles.actions}>
        <Button title="Decline" variant="secondary" onPress={onDecline} disabled={busy} style={styles.flex} />
        <Button title="Accept" onPress={onAccept} loading={busy} style={styles.flex} />
      </View>
    </Card>
  );
}

export default function Invites() {
  const { colors } = useTheme();
  const { data, error, loading, refreshing, refresh, setData } = useRequest('/invites');
  const [busyId, setBusyId] = useState(null);
  const [problem, setProblem] = useState('');

  if (loading || (error && !data)) return <CenteredState error={error} onRetry={refresh} />;

  /**
   * Answer an invite, then drop it from the list (or open the event on accept).
   * @param {object} invite
   * @param {'accept'|'decline'} answer
   */
  const answer = async (invite, answer) => {
    setBusyId(invite.id);
    setProblem('');
    try {
      const res = await api.post(`/invites/${invite.id}/${answer}`);
      setData({ invites: data.invites.filter((i) => i.id !== invite.id) });
      if (answer === 'accept') router.replace(`/event/${res.eventId}`);
    } catch (err) {
      setProblem(err.message);
      refresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <FlatList
      data={data.invites}
      keyExtractor={(i) => i.id}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
      ListHeaderComponent={problem ? <Text style={[styles.problem, { color: colors.danger }]}>{problem}</Text> : null}
      renderItem={({ item }) => (
        <InviteCard invite={item} busy={busyId === item.id} onAccept={() => answer(item, 'accept')} onDecline={() => answer(item, 'decline')} />
      )}
      ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
      ListEmptyComponent={
        <EmptyState
          icon="mail-open-outline"
          title="No invites"
          message="When someone invites you to an event using your email or mobile number, it shows up here."
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: spacing.lg, flexGrow: 1 },
  card: { padding: spacing.lg, gap: spacing.sm },
  title: { fontSize: font.body + 2, fontWeight: '700' },
  meta: { fontSize: font.small },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  problem: { fontSize: font.small, marginBottom: spacing.md },
});
