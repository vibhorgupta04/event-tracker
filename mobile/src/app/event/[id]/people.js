/**
 * People of an event (route: /event/:id/people)
 *
 *   People join by invite only: type a mobile number or email and tap Invite
 *   (POST /events/:id/invites). If they have an account the invite appears in
 *   their app; if not, they are messaged that someone invited them. An
 *   invited person is NOT in the event yet: they are listed under "Invited"
 *   (pending or declined, with a cancel button) and move into "People" only
 *   once they accept. People can be renamed (PATCH /events/:id/people/:id) or
 *   removed (DELETE ...); the server refuses to remove someone who still has
 *   expenses and says so, and that message is shown as is.
 *   Only the event owner reaches this screen.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { useRequest } from '@/hooks/use-request';
import { Avatar, Card, EmptyState, SectionTitle } from '@/components/bits';
import { TextField } from '@/components/text-field';
import { Button } from '@/components/button';
import { CenteredState, FormScreen } from '@/components/screen';
import { api } from '@/lib/api';
import { alert } from '@/lib/alert';
import { formatMoney } from '@/lib/format';
import { font, radius, spacing } from '@/theme';

/** Treat anything with an @ as an email, everything else as a mobile number. */
const contactBody = (text) => (text.includes('@') ? { email: text.trim() } : { phone: text.trim() });

/**
 * One line telling the owner what happened to an invite they just sent.
 * @param {{ delivery: 'app'|'message', to: string }} invite
 */
const inviteNotice = (invite) =>
  invite.delivery === 'app'
    ? `${invite.to} has an account. The invite is in their app; they join once they accept.`
    : `${invite.to} has no account yet. We messaged them that you invited them; they join once they sign up and accept.`;

export default function People() {
  const { id } = useLocalSearchParams();
  const { colors } = useTheme();
  const { user } = useAuth();
  const { data, error, loading, refresh, setData } = useRequest(`/events/${id}`);
  const [contact, setContact] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [editing, setEditing] = useState(null); // { id, name }

  if (loading || (error && !data)) return <CenteredState error={error} onRetry={refresh} />;

  const { event, summary } = data;
  const invites = data.invites || [];
  const totals = Object.fromEntries(summary.byPerson.map((p) => [p.personId, p]));

  /** Invite the typed contact. */
  const add = async () => {
    if (!contact.trim()) {
      setAddError('Enter their mobile number or email');
      return;
    }
    setAdding(true);
    setAddError('');
    setNotice('');
    try {
      const res = await api.post(`/events/${id}/invites`, contactBody(contact));
      setData(res);
      if (res.invite) setNotice(inviteNotice(res.invite));
      setContact('');
    } catch (err) {
      setAddError(err.message);
    } finally {
      setAdding(false);
    }
  };

  /** Save a rename. */
  const saveEdit = async () => {
    if (!editing?.name.trim()) return;
    setNotice('');
    try {
      setData(await api.patch(`/events/${id}/people/${editing.id}`, { name: editing.name.trim() }));
      setEditing(null);
    } catch (err) {
      alert('Could not rename', err.message);
    }
  };

  /** Withdraw an invite that has not been accepted. */
  const cancelInvite = async (invite) => {
    try {
      setData(await api.del(`/events/${id}/invites/${invite.id}`));
    } catch (err) {
      alert('Could not cancel', err.message);
    }
  };

  /** Remove after confirming; the server blocks people with expenses. */
  const remove = (person) =>
    alert(`Remove ${person.name}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            setData(await api.del(`/events/${id}/people/${person.id}`));
          } catch (err) {
            alert('Cannot remove', err.message);
          }
        },
      },
    ]);

  return (
    <FormScreen>
      <View style={styles.addForm}>
        <View style={styles.addRow}>
        <TextField
          style={styles.flex}
          value={contact}
          onChangeText={(t) => {
            setContact(t);
            setAddError('');
          }}
          placeholder="Their mobile or email"
          autoCapitalize="none"
          keyboardType="email-address"
          returnKeyType="done"
          onSubmitEditing={add}
          maxLength={120}
          error={addError}
        />
          <Button title="Invite" onPress={add} loading={adding} style={styles.addBtn} />
        </View>
        {notice ? <Text style={[styles.notice, { color: colors.textMuted }]}>{notice}</Text> : null}
      </View>

      {invites.length ? (
        <View style={styles.group}>
          <SectionTitle>Invited</SectionTitle>
          <Card>
            {invites.map((inv, i) => (
              <View
                key={inv.id}
                style={[styles.row, i < invites.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}
              >
                <Avatar name={inv.email || inv.phone} size={36} />
                <View style={styles.flex}>
                  <Text style={[styles.name, { color: colors.text }]}>{inv.email || inv.phone}</Text>
                  <Text style={[styles.meta, styles.badge, { color: inv.status === 'declined' ? colors.danger : colors.textMuted }]}>
                    {inv.status === 'declined' ? 'Declined' : 'Waiting to accept'}
                  </Text>
                </View>
                <Pressable hitSlop={8} onPress={() => cancelInvite(inv)} accessibilityLabel="Cancel invite">
                  <Ionicons name="close-circle-outline" size={26} color={colors.textFaint} />
                </Pressable>
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      {event.people.length ? (
        <View style={styles.group}>
          <SectionTitle>{event.people.length} {event.people.length === 1 ? 'person' : 'people'}</SectionTitle>
          <Card>
            {event.people.map((p, i) => {
              const isEditing = editing?.id === p.id;
              const stats = totals[p.id];
              return (
                <View
                  key={p.id}
                  style={[styles.row, i < event.people.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}
                >
                  <Avatar name={isEditing ? editing.name : p.name} size={36} />
                  {isEditing ? (
                    <View style={styles.flex}>
                      <TextField
                        value={editing.name}
                        onChangeText={(t) => setEditing({ ...editing, name: t })}
                        autoFocus
                        returnKeyType="done"
                        onSubmitEditing={saveEdit}
                        maxLength={60}
                      />
                    </View>
                  ) : (
                    <View style={styles.flex}>
                      <Text style={[styles.name, { color: colors.text }]}>{p.name}</Text>
                      <Text style={[styles.meta, { color: colors.textMuted }]}>
                        {formatMoney(stats?.total || 0, user?.currency)} · {stats?.count || 0} {stats?.count === 1 ? 'expense' : 'expenses'}
                      </Text>
                      {p.joined ? <Text style={[styles.meta, styles.badge, { color: colors.primary }]}>{p.you ? 'You' : 'Joined'}</Text> : null}
                    </View>
                  )}
                  {isEditing ? (
                    <>
                      <Pressable hitSlop={8} onPress={saveEdit} accessibilityLabel="Save name">
                        <Ionicons name="checkmark-circle" size={26} color={colors.primary} />
                      </Pressable>
                      <Pressable hitSlop={8} onPress={() => setEditing(null)} accessibilityLabel="Cancel">
                        <Ionicons name="close-circle-outline" size={26} color={colors.textFaint} />
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <Pressable hitSlop={8} onPress={() => setEditing({ id: p.id, name: p.name })} accessibilityLabel={`Rename ${p.name}`}>
                        <Ionicons name="pencil-outline" size={20} color={colors.textMuted} />
                      </Pressable>
                      {p.you ? null : (
                        <Pressable
                          hitSlop={8}
                          onPress={() => remove(p)}
                          accessibilityLabel={`Remove ${p.name}`}
                          style={[styles.iconBtn, { backgroundColor: colors.dangerSoft }]}
                        >
                          <Ionicons name="trash-outline" size={16} color={colors.danger} />
                        </Pressable>
                      )}
                    </>
                  )}
                </View>
              );
            })}
          </Card>
        </View>
      ) : (
        invites.length ? null : (
        <EmptyState icon="people-outline" title="No people yet" message="Invite everyone who will spend money on this event. They join once they accept." />
      )
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  addForm: { gap: spacing.sm },
  notice: { fontSize: font.small, lineHeight: 18 },
  badge: { fontWeight: '600' },
  addRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  addBtn: { minWidth: 76 },
  group: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  name: { fontSize: font.body, fontWeight: '600' },
  meta: { fontSize: font.small, marginTop: 2 },
  iconBtn: { width: 30, height: 30, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.sm },
});
