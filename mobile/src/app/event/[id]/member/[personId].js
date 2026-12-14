/**
 * Member settings (route: /event/:id/member/:personId)
 *
 *   The owner's view of one person in an event, opened from the People screen.
 *   From here they can:
 *     - manage the relationship with their account, when they have one:
 *       add / accept / remove friend, block / unblock, report (/relations/*)
 *     - see the other events they both belong to (shared groups)
 *     - remove them from this event (DELETE /events/:id/people/:personId)
 *
 *   Relationship actions and shared groups only appear for a person linked to a
 *   real account (one who joined); a name-only person shows just remove.
 */
import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useRequest } from '@/hooks/use-request';
import { Avatar, Card, ListRow, SectionTitle } from '@/components/bits';
import { CenteredState, FormScreen } from '@/components/screen';
import { api } from '@/lib/api';
import { alert } from '@/lib/alert';
import { font, spacing } from '@/theme';

/** Report reasons, as { label } -> server reason key. */
const REPORT_REASONS = [
  { key: 'spam', label: 'Spam' },
  { key: 'harassment', label: 'Harassment' },
  { key: 'fake_account', label: 'Fake account' },
  { key: 'inappropriate', label: 'Inappropriate behaviour' },
  { key: 'other', label: 'Something else' },
];

/** One-line summary of the relationship. */
const STATUS_TEXT = {
  friends: 'Friends',
  request_sent: 'Friend request sent',
  request_received: 'Wants to be friends',
  blocked: 'Blocked',
  blocked_by: 'This person has blocked you',
  none: 'Not connected',
};

export default function MemberSettings() {
  const { id, personId } = useLocalSearchParams();
  const { colors } = useTheme();
  const eventReq = useRequest(`/events/${id}`);

  const event = eventReq.data?.event;
  const person = event?.people.find((p) => p.id === personId);
  const userId = person?.userId || null;

  // Relationship + shared events load once we know the person's account id.
  const relReq = useRequest(userId ? `/relations/${userId}` : null);
  const relation = relReq.data;

  if (eventReq.loading || (eventReq.error && !event)) {
    return <CenteredState error={eventReq.error} onRetry={eventReq.refresh} />;
  }
  if (!person) {
    return <CenteredState error={{ message: 'This person is no longer in the event.' }} onRetry={() => router.back()} />;
  }

  /** Run a relation mutation and fold the new status back into the screen. */
  const runRelation = async (fn) => {
    try {
      const res = await fn();
      if (relReq.data) relReq.setData({ ...relReq.data, status: res.status });
    } catch (err) {
      alert('Something went wrong', err.message);
    }
  };

  const addFriend = () => runRelation(() => api.post(`/relations/${userId}/friend`));
  const acceptFriend = () => runRelation(() => api.post(`/relations/${userId}/friend/accept`));
  const removeFriend = () =>
    alert(`Remove ${person.name} from friends?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => runRelation(() => api.del(`/relations/${userId}/friend`)) },
    ]);
  const cancelRequest = () => runRelation(() => api.del(`/relations/${userId}/friend`));
  const declineRequest = () => runRelation(() => api.del(`/relations/${userId}/friend`));

  const block = () =>
    alert(`Block ${person.name}?`, 'They won’t be able to invite you or join your events, and you won’t be able to invite them. Any friendship is removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => runRelation(() => api.post(`/relations/${userId}/block`)) },
    ]);
  const unblock = () => runRelation(() => api.del(`/relations/${userId}/block`));

  const report = () =>
    alert('Report this person', 'Why are you reporting them?', [
      ...REPORT_REASONS.map((r) => ({
        text: r.label,
        onPress: async () => {
          try {
            await api.post(`/relations/${userId}/report`, { reason: r.key, eventId: id });
            alert('Thanks for letting us know', 'Our team will review this report.');
          } catch (err) {
            alert('Could not report', err.message);
          }
        },
      })),
      { text: 'Cancel', style: 'cancel' },
    ]);

  /** Remove the person from this event, then go back on success. */
  const removeFromGroup = () =>
    alert(`Remove ${person.name} from this event?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.del(`/events/${id}/people/${personId}`);
            router.back();
          } catch (err) {
            alert('Cannot remove', err.message);
          }
        },
      },
    ]);

  // The relation rows shown for the current status.
  const friendAction = {
    none: { title: 'Add friend', icon: 'person-add-outline', onPress: addFriend },
    request_sent: { title: 'Cancel friend request', icon: 'close-circle-outline', onPress: cancelRequest },
    request_received: { title: 'Accept friend request', icon: 'checkmark-circle-outline', color: colors.primary, onPress: acceptFriend },
    friends: { title: 'Remove from friends', icon: 'person-remove-outline', onPress: removeFriend },
  }[relation?.status];

  const sharedEvents = relation?.sharedEvents || [];

  return (
    <FormScreen>
      <View style={styles.headerCard}>
        <Avatar name={person.name} size={72} />
        <Text style={[styles.name, { color: colors.text }]}>{person.name}</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          {person.joined ? (relation ? STATUS_TEXT[relation.status] : 'Joined') : 'Not joined yet'}
        </Text>
      </View>

      {userId && !person.you && relation?.status !== 'self' ? (
        <View style={styles.group}>
          <SectionTitle>Manage relation</SectionTitle>
          <Card>
            {relReq.loading && !relation ? (
              <View style={styles.loadingRow}>
                <Text style={[styles.sub, { color: colors.textMuted }]}>Loading…</Text>
              </View>
            ) : relation?.status === 'blocked_by' ? (
              <>
                <View style={styles.noteRow}>
                  <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} />
                  <Text style={[styles.note, { color: colors.textMuted }]}>This person has blocked you. You can still report them.</Text>
                </View>
                <ListRow icon="ban-outline" iconColor={colors.danger} title="Block them too" destructive onPress={block} />
                <ListRow icon="flag-outline" iconColor={colors.danger} title="Report user" destructive onPress={report} last />
              </>
            ) : relation?.status === 'blocked' ? (
              <>
                <ListRow icon="lock-open-outline" title="Unblock user" onPress={unblock} />
                <ListRow icon="flag-outline" iconColor={colors.danger} title="Report user" destructive onPress={report} last />
              </>
            ) : (
              <>
                {friendAction ? (
                  <ListRow icon={friendAction.icon} iconColor={friendAction.color} title={friendAction.title} onPress={friendAction.onPress} hideChevron />
                ) : null}
                {relation?.status === 'request_received' ? (
                  <ListRow icon="close-circle-outline" title="Decline request" onPress={declineRequest} hideChevron />
                ) : null}
                <ListRow icon="ban-outline" iconColor={colors.danger} title="Block user" destructive onPress={block} />
                <ListRow icon="flag-outline" iconColor={colors.danger} title="Report user" destructive onPress={report} last />
              </>
            )}
          </Card>
        </View>
      ) : null}

      {userId && !person.you ? (
        <View style={styles.group}>
          <SectionTitle>Shared groups</SectionTitle>
          {sharedEvents.length ? (
            <Card>
              {sharedEvents.map((ev, i) => {
                const isCurrent = ev.id === id;
                return (
                  <ListRow
                    key={ev.id}
                    icon="calendar-clear-outline"
                    title={ev.name}
                    right={isCurrent ? <Text style={[styles.thisTag, { color: colors.textFaint }]}>This event</Text> : undefined}
                    onPress={isCurrent ? undefined : () => router.push(`/event/${ev.id}`)}
                    last={i === sharedEvents.length - 1}
                  />
                );
              })}
            </Card>
          ) : (
            <Card>
              <View style={styles.loadingRow}>
                <Text style={[styles.sub, { color: colors.textMuted }]}>No shared groups yet.</Text>
              </View>
            </Card>
          )}
        </View>
      ) : null}

      <View style={styles.group}>
        <Card>
          <ListRow icon="trash-outline" title="Remove from group" destructive onPress={removeFromGroup} last />
        </Card>
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  headerCard: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  name: { fontSize: font.title + 2, fontWeight: '700' },
  sub: { fontSize: font.body },
  group: { gap: spacing.sm },
  loadingRow: { padding: spacing.lg },
  noteRow: { flexDirection: 'row', gap: spacing.sm, padding: spacing.lg, alignItems: 'center' },
  note: { flex: 1, fontSize: font.small, lineHeight: 18 },
  thisTag: { fontSize: font.small },
});
