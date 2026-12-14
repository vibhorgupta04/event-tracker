/**
 * Event settings (route: /event/:id/settings)
 *
 *   The owner's management hub for one event, opened from the gear in the
 *   event header. From here they can:
 *     - set, change or remove the group photo (PATCH/DELETE /events/:id/image)
 *     - edit the event's details (name, date, description)
 *     - manage people and pending invites
 *     - create, share or revoke a shareable invite link
 *       (POST/DELETE /events/:id/invite-link); the link joins anyone signed in
 *     - delete the event with all its expenses
 *
 *   A member gets their own smaller version of this screen instead
 *   (MemberSettings below): suggest someone to invite (the owner approves it)
 *   and leave the event.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useRequest } from '@/hooks/use-request';
import { Button } from '@/components/button';
import { Card, ListRow, SectionTitle } from '@/components/bits';
import { ConfirmModal } from '@/components/confirm-modal';
import { TextField } from '@/components/text-field';
import { CenteredState, FormScreen } from '@/components/screen';
import { GroupPhotoPicker } from '@/components/group-photo';
import { api } from '@/lib/api';
import { alert } from '@/lib/alert';
import { copyLink, shareLink } from '@/lib/share';
import { formatDate } from '@/lib/format';
import { font, radius, spacing } from '@/theme';

/** The shareable URL for a join token (a deep link on native, a web URL on web). */
const joinUrl = (token) => Linking.createURL(`/join/${token}`);

/** Treat anything with an @ as an email, everything else as a mobile number. */
const contactBody = (text) => (text.includes('@') ? { email: text.trim() } : { phone: text.trim() });

/**
 * Settings for a member (not the owner): suggest someone to invite, which the
 * owner must approve, and leave the event.
 * @param {{ id: string, event: object, invites: object[], setData: (d: object) => void }} props
 */
function MemberSettings({ id, event, invites, setData }) {
  const { colors } = useTheme();
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const suggestions = (invites || []).filter((i) => i.status === 'proposed');

  /** Suggest a contact for the owner to approve (POST /events/:id/invites). */
  const suggest = async () => {
    if (!contact.trim()) {
      setErr('Enter their mobile number or email');
      return;
    }
    setBusy(true);
    setErr('');
    setNote('');
    try {
      setData(await api.post(`/events/${id}/invites`, contactBody(contact)));
      setContact('');
      setNote('Sent to the owner to approve.');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  /** Withdraw one of my own suggestions (DELETE /events/:id/invites/:inviteId). */
  const cancelSuggestion = async (inv) => {
    try {
      setData(await api.del(`/events/${id}/invites/${inv.id}`));
    } catch (e) {
      alert('Could not cancel', e.message);
    }
  };

  /** Leave the event (POST /events/:id/leave), then go home. */
  const doLeave = async () => {
    setLeaving(true);
    try {
      await api.post(`/events/${id}/leave`);
      router.dismissTo('/');
    } catch (e) {
      setLeaving(false);
      setConfirmLeave(false);
      alert('Could not leave', e.message);
    }
  };

  return (
    <FormScreen>
      <View style={styles.group}>
        <SectionTitle>Event</SectionTitle>
        <Card style={styles.linkCard}>
          <Text style={[styles.memberName, { color: colors.text }]}>{event.name}</Text>
          <Text style={[styles.linkHint, { color: colors.textMuted }]}>{formatDate(event.date)}</Text>
          {event.description ? <Text style={[styles.linkHint, { color: colors.textMuted }]}>{event.description}</Text> : null}
        </Card>
      </View>

      <View style={styles.group}>
        <SectionTitle>Invite someone</SectionTitle>
        <Card style={styles.linkCard}>
          <Text style={[styles.linkHint, { color: colors.textMuted }]}>
            Suggest someone to invite. The event owner approves before they’re added.
          </Text>
          <View style={styles.addRow}>
            <TextField
              style={styles.flex}
              value={contact}
              onChangeText={(t) => {
                setContact(t);
                setErr('');
              }}
              placeholder="Their mobile or email"
              autoCapitalize="none"
              keyboardType="email-address"
              returnKeyType="done"
              onSubmitEditing={suggest}
              maxLength={120}
              error={err}
            />
            <Button title="Suggest" onPress={suggest} loading={busy} style={styles.addBtn} />
          </View>
          {note ? <Text style={[styles.note, { color: colors.textMuted }]}>{note}</Text> : null}
        </Card>

        {suggestions.length ? (
          <Card>
            {suggestions.map((inv, i) => (
              <View
                key={inv.id}
                style={[styles.inviteRow, i < suggestions.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}
              >
                <View style={styles.flex}>
                  <Text style={[styles.memberName, { color: colors.text }]} numberOfLines={1}>{inv.email || inv.phone}</Text>
                  <Text style={[styles.linkHint, { color: colors.textMuted }]}>Waiting for the owner to approve</Text>
                </View>
                <Pressable hitSlop={8} onPress={() => cancelSuggestion(inv)} accessibilityLabel="Cancel suggestion">
                  <Ionicons name="close-circle-outline" size={24} color={colors.textFaint} />
                </Pressable>
              </View>
            ))}
          </Card>
        ) : null}
      </View>

      <View style={styles.group}>
        <SectionTitle>Leave</SectionTitle>
        <Card>
          <ListRow
            icon="exit-outline"
            title="Leave event"
            subtitle="You’ll lose access; anything you spent stays in the group"
            destructive
            onPress={() => setConfirmLeave(true)}
            last
          />
        </Card>
      </View>

      <ConfirmModal
        visible={confirmLeave}
        title={`Leave "${event.name}"?`}
        message="You’ll no longer see this event or add expenses. Anything you already spent stays in the group’s records."
        confirmLabel="Leave"
        destructive
        busy={leaving}
        onConfirm={doLeave}
        onCancel={() => setConfirmLeave(false)}
      />
    </FormScreen>
  );
}

export default function EventSettings() {
  const { id } = useLocalSearchParams();
  const { colors } = useTheme();
  const { data, error, loading, refresh, setData } = useRequest(`/events/${id}`);
  const [linkBusy, setLinkBusy] = useState(false);
  const [note, setNote] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (loading || (error && !data)) return <CenteredState error={error} onRetry={refresh} />;

  const { event } = data;

  if (event.role !== 'owner') {
    return <MemberSettings id={id} event={event} invites={data.invites} setData={setData} />;
  }

  const peopleCount = event.people.length;
  const link = event.joinToken ? joinUrl(event.joinToken) : null;

  /** Create the invite link if there isn't one yet. */
  const createLink = async () => {
    setLinkBusy(true);
    setNote('');
    try {
      setData(await api.post(`/events/${id}/invite-link`));
    } catch (err) {
      alert('Could not create link', err.message);
    } finally {
      setLinkBusy(false);
    }
  };

  /** Revoke the current link, then mint a fresh one, so old copies stop working. */
  const resetLink = () =>
    alert('Reset invite link?', 'The current link will stop working. Anyone you want in will need the new link.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        style: 'destructive',
        onPress: async () => {
          setLinkBusy(true);
          setNote('');
          try {
            await api.del(`/events/${id}/invite-link`);
            setData(await api.post(`/events/${id}/invite-link`));
            setNote('New link ready.');
          } catch (err) {
            alert('Could not reset link', err.message);
          } finally {
            setLinkBusy(false);
          }
        },
      },
    ]);

  /** Revoke the link entirely. */
  const revokeLink = () =>
    alert('Turn off invite link?', 'The link will stop working. You can create a new one anytime.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Turn off',
        style: 'destructive',
        onPress: async () => {
          setLinkBusy(true);
          setNote('');
          try {
            setData(await api.del(`/events/${id}/invite-link`));
          } catch (err) {
            alert('Could not turn off link', err.message);
          } finally {
            setLinkBusy(false);
          }
        },
      },
    ]);

  const onShare = async () => {
    const status = await shareLink(link, `Join "${event.name}" on Event Expenses`);
    if (status === 'copied') setNote('Link copied to clipboard.');
  };

  const onCopy = async () => {
    await copyLink(link);
    setNote('Link copied to clipboard.');
  };

  const doDelete = async () => {
    setDeleting(true);
    try {
      await api.del(`/events/${id}`);
      router.dismissTo('/');
    } catch (err) {
      setDeleting(false);
      setConfirmOpen(false);
      alert('Could not delete', err.message);
    }
  };

  return (
    <FormScreen>
      <GroupPhotoPicker event={event} onUpdated={setData} />

      <View style={styles.group}>
        <SectionTitle>Event</SectionTitle>
        <Card>
          <ListRow icon="create-outline" title="Edit details" subtitle="Name, date and description" onPress={() => router.push(`/event/${id}/edit`)} />
          <ListRow
            icon="people-outline"
            title="People & invites"
            subtitle={`${peopleCount} ${peopleCount === 1 ? 'person' : 'people'} · invite by mobile or email`}
            onPress={() => router.push(`/event/${id}/people`)}
            last
          />
        </Card>
      </View>

      <View style={styles.group}>
        <SectionTitle>Invite by link</SectionTitle>
        {link ? (
          <Card style={styles.linkCard}>
            <Text style={[styles.linkHint, { color: colors.textMuted }]}>
              Anyone with this link can join the event after they sign in.
            </Text>
            <View style={[styles.linkBox, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
              <Ionicons name="link-outline" size={16} color={colors.textMuted} />
              <Text style={[styles.linkText, { color: colors.text }]} numberOfLines={1}>
                {link}
              </Text>
            </View>
            <View style={styles.linkActions}>
              <Button title="Share" icon="share-outline" onPress={onShare} style={styles.flex} disabled={linkBusy} />
              <Button title="Copy" icon="copy-outline" variant="secondary" onPress={onCopy} style={styles.flex} disabled={linkBusy} />
            </View>
            <View style={styles.linkLinks}>
              <Text onPress={linkBusy ? undefined : resetLink} style={[styles.textAction, { color: colors.primary }]}>
                Reset link
              </Text>
              <Text onPress={linkBusy ? undefined : revokeLink} style={[styles.textAction, { color: colors.danger }]}>
                Turn off
              </Text>
            </View>
          </Card>
        ) : (
          <Card style={styles.linkCard}>
            <Text style={[styles.linkHint, { color: colors.textMuted }]}>
              Create a link you can send to anyone. They join the event as soon as they open it and sign in.
            </Text>
            <Button title="Create invite link" icon="link-outline" onPress={createLink} loading={linkBusy} />
          </Card>
        )}
        {note ? <Text style={[styles.note, { color: colors.textMuted }]}>{note}</Text> : null}
      </View>

      <View style={styles.group}>
        <SectionTitle>Danger zone</SectionTitle>
        <Card>
          <ListRow icon="trash-outline" title="Delete event" subtitle="Removes the event and all its expenses" destructive onPress={() => setConfirmOpen(true)} last />
        </Card>
      </View>

      <ConfirmModal
        visible={confirmOpen}
        title={`Delete "${event.name}"?`}
        message={`This deletes the event and all ${event.expenseCount} of its expenses and bills. This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onConfirm={doDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: spacing.sm },
  // Member settings.
  memberName: { fontSize: font.body, fontWeight: '600' },
  addRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  addBtn: { minWidth: 92 },
  inviteRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  linkCard: { padding: spacing.lg, gap: spacing.md },
  linkHint: { fontSize: font.small, lineHeight: 18 },
  linkBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
  linkText: { flex: 1, fontSize: font.small },
  linkActions: { flexDirection: 'row', gap: spacing.sm },
  linkLinks: { flexDirection: 'row', justifyContent: 'space-between' },
  textAction: { fontSize: font.small, fontWeight: '600' },
  note: { fontSize: font.small, paddingHorizontal: spacing.xs },
});
