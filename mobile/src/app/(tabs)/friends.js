/**
 * Friends (tab, route: /friends)
 *
 *   Everyone the current user is connected to, plus the requests waiting on
 *   either side and the people they've blocked (GET /relations):
 *     - Requests received: Accept (POST /relations/:id/friend/accept) or
 *       Decline (DELETE /relations/:id/friend)
 *     - Requests sent: Cancel (DELETE /relations/:id/friend)
 *     - Friends: a "..." menu to remove, block or report
 *     - Blocked: Unblock (DELETE /relations/:id/block)
 *
 *   A bottom tab between Events and Account. Blocking or reporting a friend
 *   moves them off the friends list; unblocking only lifts the block and does
 *   not restore any removed friendship.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useRequest } from '@/hooks/use-request';
import { Avatar, Card, EmptyState, SectionTitle } from '@/components/bits';
import { CenteredState, FormScreen } from '@/components/screen';
import { api } from '@/lib/api';
import { alert } from '@/lib/alert';
import { font, spacing } from '@/theme';

const REPORT_REASONS = [
  { key: 'spam', label: 'Spam' },
  { key: 'harassment', label: 'Harassment' },
  { key: 'fake_account', label: 'Fake account' },
  { key: 'inappropriate', label: 'Inappropriate behaviour' },
  { key: 'other', label: 'Something else' },
];

export default function Friends() {
  const { colors } = useTheme();
  const { data, error, loading, refresh } = useRequest('/relations');

  if (loading || (error && !data)) return <CenteredState error={error} onRetry={refresh} />;

  const { friends = [], incoming = [], outgoing = [], blocked = [] } = data;

  /** Run a request, then reload the lists. */
  const run = async (fn, failTitle) => {
    try {
      await fn();
      refresh();
    } catch (err) {
      alert(failTitle, err.message);
    }
  };

  const accept = (u) => run(() => api.post(`/relations/${u.id}/friend/accept`), 'Could not accept');
  const removeOrDecline = (u) => run(() => api.del(`/relations/${u.id}/friend`), 'Could not update');
  const unblock = (u) =>
    alert(`Unblock ${u.name || 'this person'}?`, 'They’ll be able to invite you and join your events again. Your friendship isn’t restored.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unblock', onPress: () => run(() => api.del(`/relations/${u.id}/block`), 'Could not unblock') },
    ]);
  const block = (u) =>
    alert(`Block ${u.name || 'this person'}?`, 'They won’t be able to invite you or join your events. Any friendship is removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => run(() => api.post(`/relations/${u.id}/block`), 'Could not block') },
    ]);
  const report = (u) =>
    alert('Report this person', 'Why are you reporting them?', [
      ...REPORT_REASONS.map((r) => ({
        text: r.label,
        onPress: async () => {
          try {
            await api.post(`/relations/${u.id}/report`, { reason: r.key });
            alert('Thanks for letting us know', 'Our team will review this report.');
          } catch (err) {
            alert('Could not report', err.message);
          }
        },
      })),
      { text: 'Cancel', style: 'cancel' },
    ]);

  const friendMenu = (u) =>
    alert(u.name || 'Friend', undefined, [
      { text: 'Remove friend', style: 'destructive', onPress: () => removeOrDecline(u) },
      { text: 'Block', style: 'destructive', onPress: () => block(u) },
      { text: 'Report', onPress: () => report(u) },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const Row = ({ u, children, divider }) => (
    <View style={[styles.row, divider && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}>
      <Avatar name={u.name || u.email || u.phone} size={40} />
      <View style={styles.flex}>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
          {u.name || u.email || u.phone}
        </Text>
        {u.name ? (
          <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
            {u.email || u.phone}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );

  const empty = !friends.length && !incoming.length && !outgoing.length && !blocked.length;

  return (
    <FormScreen contentStyle={styles.content}>
      {incoming.length ? (
        <View style={styles.group}>
          <SectionTitle>Requests</SectionTitle>
          <Card>
            {incoming.map((it, i) => (
              <Row key={it.user.id} u={it.user} divider={i < incoming.length - 1}>
                <Pressable hitSlop={8} onPress={() => accept(it.user)} accessibilityLabel="Accept">
                  <Ionicons name="checkmark-circle" size={28} color={colors.primary} />
                </Pressable>
                <Pressable hitSlop={8} onPress={() => removeOrDecline(it.user)} accessibilityLabel="Decline">
                  <Ionicons name="close-circle-outline" size={28} color={colors.textFaint} />
                </Pressable>
              </Row>
            ))}
          </Card>
        </View>
      ) : null}

      {outgoing.length ? (
        <View style={styles.group}>
          <SectionTitle>Requests sent</SectionTitle>
          <Card>
            {outgoing.map((it, i) => (
              <Row key={it.user.id} u={it.user} divider={i < outgoing.length - 1}>
                <Pressable hitSlop={8} onPress={() => removeOrDecline(it.user)} accessibilityLabel="Cancel request">
                  <Text style={[styles.action, { color: colors.primary }]}>Cancel</Text>
                </Pressable>
              </Row>
            ))}
          </Card>
        </View>
      ) : null}

      {friends.length ? (
        <View style={styles.group}>
          <SectionTitle>{friends.length} {friends.length === 1 ? 'friend' : 'friends'}</SectionTitle>
          <Card>
            {friends.map((it, i) => (
              <Row key={it.user.id} u={it.user} divider={i < friends.length - 1}>
                <Pressable hitSlop={10} onPress={() => friendMenu(it.user)} accessibilityLabel={`Options for ${it.user.name || 'friend'}`}>
                  <Ionicons name="ellipsis-vertical" size={20} color={colors.textMuted} />
                </Pressable>
              </Row>
            ))}
          </Card>
        </View>
      ) : null}

      {blocked.length ? (
        <View style={styles.group}>
          <SectionTitle>Blocked</SectionTitle>
          <Card>
            {blocked.map((it, i) => (
              <Row key={it.user.id} u={it.user} divider={i < blocked.length - 1}>
                <Pressable hitSlop={8} onPress={() => unblock(it.user)} accessibilityLabel={`Unblock ${it.user.name || 'this person'}`}>
                  <Text style={[styles.action, { color: colors.primary }]}>Unblock</Text>
                </Pressable>
              </Row>
            ))}
          </Card>
        </View>
      ) : null}

      {empty ? (
        <EmptyState
          icon="people-circle-outline"
          title="No friends yet"
          message="Open a person from an event you share and tap Add friend to connect."
        />
      ) : null}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  // Extra bottom padding clears the floating pill tab bar.
  content: { paddingBottom: 110 },
  flex: { flex: 1 },
  group: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  name: { fontSize: font.body, fontWeight: '600' },
  meta: { fontSize: font.small, marginTop: 2 },
  action: { fontSize: font.body, fontWeight: '600' },
});
