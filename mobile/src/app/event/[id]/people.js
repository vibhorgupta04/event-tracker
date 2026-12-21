/**
 * People of an event (route: /event/:id/people)
 *
 *   People join by invite only: type a mobile number or email and tap Invite
 *   (POST /events/:id/invites). If they have an account the invite appears in
 *   their app; if not, they are messaged that someone invited them. An
 *   invited person is NOT in the event yet: they are listed under "Invited"
 *   (pending or declined, with a cancel button) and move into "People" only
 *   once they accept.
 *
 *   Your friends (GET /relations) who are not in the event yet are listed
 *   under "Your friends" with a one-tap Invite, which sends the same invite
 *   using the email or mobile on their account; an open invite shows as
 *   "Invited". You are not listed yourself: as owner you are always in it.
 *
 *   Each person row opens their member settings (rename, manage the
 *   relationship, shared groups, remove) on tap; the "..." button is a quick
 *   menu to open those settings or remove them from the group. Removing is
 *   refused by the server while they still have expenses, and that message is
 *   shown as is. Only the event owner reaches this screen.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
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
  // Your friends, offered for a one-tap invite (GET /relations).
  const relationsReq = useRequest('/relations');
  const [contact, setContact] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [invitingId, setInvitingId] = useState(null);

  if (loading || (error && !data)) return <CenteredState error={error} onRetry={refresh} />;

  const { event, summary } = data;
  const invites = data.invites || [];
  const totals = Object.fromEntries(summary.byPerson.map((p) => [p.personId, p]));
  // Everyone else in the event; your own entry is left out (you're always in it).
  const people = event.people.filter((p) => !p.you);

  // Friends not in the event yet, each marked if an invite is already open.
  const memberIds = new Set(event.people.map((p) => p.userId).filter(Boolean));
  const invitedContacts = new Set(
    invites.filter((inv) => inv.status !== 'declined').flatMap((inv) => [inv.email, inv.phone]).filter(Boolean).map((c) => c.toLowerCase()),
  );
  const friends = (relationsReq.data?.friends || [])
    .map((f) => f.user)
    .filter((u) => u && (u.email || u.phone) && !memberIds.has(u.id))
    .map((u) => ({ ...u, invited: [u.email, u.phone].some((c) => c && invitedContacts.has(c.toLowerCase())) }));

  /** Invite a friend by the contact on their account. */
  const inviteFriend = async (friend) => {
    setInvitingId(friend.id);
    setNotice('');
    try {
      const res = await api.post(`/events/${id}/invites`, friend.email ? { email: friend.email } : { phone: friend.phone });
      setData(res);
      if (res.invite) setNotice(`Invite sent to ${friend.name || res.invite.to}. They join once they accept.`);
    } catch (err) {
      alert('Could not invite', err.message);
    } finally {
      setInvitingId(null);
    }
  };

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

  /** Withdraw an invite that has not been accepted (or reject a member's suggestion). */
  const cancelInvite = async (invite) => {
    try {
      setData(await api.del(`/events/${id}/invites/${invite.id}`));
    } catch (err) {
      alert('Could not cancel', err.message);
    }
  };

  /** Approve a member's suggested invite so it goes out (POST .../approve). */
  const approveInvite = async (invite) => {
    try {
      setData(await api.post(`/events/${id}/invites/${invite.id}/approve`));
    } catch (err) {
      alert('Could not approve', err.message);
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

  const openMember = (person) => router.push(`/event/${id}/member/${person.id}`);

  /** The "..." quick menu for a member row. */
  const openMenu = (person) =>
    alert(person.name, undefined, [
      { text: 'View settings', onPress: () => openMember(person) },
      { text: 'Remove from group', style: 'destructive', onPress: () => remove(person) },
      { text: 'Cancel', style: 'cancel' },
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

      {friends.length ? (
        <View style={styles.group}>
          <SectionTitle>Your friends</SectionTitle>
          <Card>
            {friends.map((f, i) => (
              <View
                key={f.id}
                style={[styles.row, i < friends.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}
              >
                <Avatar name={f.name || f.email || f.phone} size={36} />
                <View style={styles.flex}>
                  <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{f.name || f.email || f.phone}</Text>
                  {f.name ? <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>{f.email || f.phone}</Text> : null}
                </View>
                {f.invited ? (
                  <Text style={[styles.invitedTag, { color: colors.textMuted }]}>Invited</Text>
                ) : (
                  <Button title="Invite" compact onPress={() => inviteFriend(f)} loading={invitingId === f.id} disabled={!!invitingId} />
                )}
              </View>
            ))}
          </Card>
        </View>
      ) : null}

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
                    {inv.status === 'declined'
                      ? 'Declined'
                      : inv.status === 'proposed'
                        ? `Suggested by ${inv.suggestedBy || 'a member'}`
                        : 'Waiting to accept'}
                  </Text>
                </View>
                {inv.status === 'proposed' ? (
                  <>
                    <Pressable hitSlop={8} onPress={() => approveInvite(inv)} accessibilityLabel="Approve invite">
                      <Ionicons name="checkmark-circle" size={26} color={colors.primary} />
                    </Pressable>
                    <Pressable hitSlop={8} onPress={() => cancelInvite(inv)} accessibilityLabel="Reject invite">
                      <Ionicons name="close-circle-outline" size={26} color={colors.textFaint} />
                    </Pressable>
                  </>
                ) : (
                  <Pressable hitSlop={8} onPress={() => cancelInvite(inv)} accessibilityLabel="Cancel invite">
                    <Ionicons name="close-circle-outline" size={26} color={colors.textFaint} />
                  </Pressable>
                )}
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      {people.length ? (
        <View style={styles.group}>
          <SectionTitle>In this event · {people.length}</SectionTitle>
          <Card>
            {people.map((p, i) => {
              const stats = totals[p.id];
              const divider = i < people.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border };
              const body = (
                <>
                  <Avatar name={p.name} size={36} />
                  <View style={styles.flex}>
                    <Text style={[styles.name, { color: colors.text }]}>{p.name}</Text>
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      {formatMoney(stats?.total || 0, user?.currency)} · {stats?.count || 0} {stats?.count === 1 ? 'expense' : 'expenses'}
                    </Text>
                    {/* {p.joined ? <Text style={[styles.meta, styles.badge, { color: colors.primary }]}>{p.you ? 'You' : 'Joined'}</Text> : null} */}
                  </View>
                </>
              );

              return (
                <Pressable
                  key={p.id}
                  onPress={() => openMember(p)}
                  style={({ pressed }) => [styles.row, divider, pressed && { backgroundColor: colors.surfaceAlt }]}
                  accessibilityLabel={`${p.name} settings`}
                >
                  {body}
                  {/* <Pressable hitSlop={10} onPress={() => openMenu(p)} accessibilityLabel={`More options for ${p.name}`} style={styles.menuBtn}>
                    <Ionicons name="ellipsis-vertical" size={20} color={colors.textMuted} />
                  </Pressable> */}
                </Pressable>
              );
            })}
          </Card>
        </View>
      ) : (
        invites.length || friends.length ? null : (
          <EmptyState icon="people-outline" title="No one else yet" message="Invite everyone who will spend money on this event by mobile or email. They join once they accept." />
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
  invitedTag: { fontSize: font.small, fontWeight: '600', paddingHorizontal: spacing.sm },
  menuBtn: { padding: spacing.xs, borderRadius: radius.pill },
});
