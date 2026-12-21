/**
 * InviteCard:
 *
 *   Shown on an event the owner has to themselves ("You're the only one
 *   here!"), in place of the empty expense list. Two ways to bring people in:
 *
 *     Add members   opens the event's People screen
 *     Share a link  shares the event's invite link, creating it first
 *                   (POST /events/:id/invite-link) if there isn't one yet
 *
 *   <InviteCard event onEventData />
 *
 *   `onEventData(payload)` receives the refreshed event payload when a link
 *   had to be created, so the screen's copy of the event stays current.
 */
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import { useTheme } from '@/context/theme';
import { Button } from '@/components/button';
import { Card } from '@/components/bits';
import { api } from '@/lib/api';
import { alert } from '@/lib/alert';
import { shareLink } from '@/lib/share';
import { font, radius, spacing } from '@/theme';

/**
 * @param {{ event: { id: string, name: string, joinToken?: string|null }, onEventData?: (data: object) => void }} props
 */
export function InviteCard({ event, onEventData }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);

  /** Share the invite link, minting one first when the event has none. */
  const share = async () => {
    setBusy(true);
    try {
      let token = event.joinToken;
      if (!token) {
        const data = await api.post(`/events/${event.id}/invite-link`);
        onEventData?.(data);
        token = data.event.joinToken;
      }
      const status = await shareLink(Linking.createURL(`/join/${token}`), `Join "${event.name}" on Event Expenses`);
      if (status === 'copied') alert('Link copied', 'Send it to anyone you want in this event.');
    } catch (err) {
      alert('Could not share link', err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={styles.card}>
      <Text style={[styles.text, { color: colors.textMuted }]}>You’re the only one here!</Text>
      <Button
        title="Add members"
        icon="person-add-outline"
        onPress={() => router.push(`/event/${event.id}/people`)}
        style={styles.btn}
      />
      <Button title="Share a link" variant="secondary" onPress={share} loading={busy} style={[styles.btn, { borderColor: colors.border }]} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.lg, gap: spacing.md, marginTop: spacing.sm },
  text: { fontSize: font.body, textAlign: 'center', marginBottom: spacing.xs },
  btn: { borderRadius: radius.pill, minHeight: 50 },
});
