/**
 * Events (route: /)
 *
 *   All my events, newest first, each with its total and expense count
 *   (GET /events), including ones I joined by invite (marked "Shared"). A
 *   banner links to pending invites (GET /invites). A header card sums every
 *   event. Tap an event to open it;
 *   "+" creates a new one.
 */
import { useEffect, useLayoutEffect } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { useRequest } from '@/hooks/use-request';
import { Button } from '@/components/button';
import { Card, EmptyState } from '@/components/bits';
import { EventImage } from '@/components/group-photo';
import { CenteredState } from '@/components/screen';
import { api } from '@/lib/api';
import { alert } from '@/lib/alert';
import { takePendingJoin } from '@/lib/pending-join';
import { formatDate, formatMoney } from '@/lib/format';
import { font, radius, spacing } from '@/theme';

/** One event in the list. */
function EventCard({ event, currency }) {
  const { colors } = useTheme();
  return (
    <>
      <Pressable
        onPress={() => router.push(`/event/${event.id}`)}
        style={({ pressed }) => [
          styles.eventCard,
          { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <EventImage event={event} size={42} rounded={false} />
        <View style={styles.eventBody}>
          <Text style={[styles.eventName, { color: colors.text }]} numberOfLines={1}>
            {event.name}
          </Text>
          <Text style={[styles.eventMeta, { color: colors.textMuted }]} numberOfLines={1}>
            {event.role === 'member' ? 'Shared · ' : ''}{formatDate(event.date)} · {event.people.length} {event.people.length === 1 ? 'person' : 'people'}
          </Text>
        </View>
        <View style={styles.eventRight}>
          <Text style={[styles.eventTotal, { color: colors.text }]}>{formatMoney(event.total, currency)}</Text>
          <Text style={[styles.eventMeta, { color: colors.textFaint }]}>
            {event.expenseCount} {event.expenseCount === 1 ? 'expense' : 'expenses'}
          </Text>
        </View>
      </Pressable>
    </>
  );
}

export default function Events() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const { data, error, loading, refreshing, refresh } = useRequest('/events');
  const invitesReq = useRequest('/invites');
  const invitesCount = invitesReq.data?.invites.length || 0;
  const events = data?.events || [];
  const grandTotal = events.reduce((sum, e) => sum + e.total, 0);

  const navigation = useNavigation();

  // If the user arrived here right after signing in from an invite link,
  // finish joining the event the link pointed to, then open it.
  useEffect(() => {
    if (!user) return;
    const token = takePendingJoin();
    if (!token) return;
    (async () => {
      try {
        const { eventId } = await api.post('/events/join', { token });
        refresh();
        router.push(`/event/${eventId}`);
      } catch (err) {
        alert('Could not join event', err.message);
      }
    })();
  }, [user, refresh]);

  // "+" in the header opens the new-event form.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable onPress={() => router.push('/event/new')} hitSlop={10} accessibilityLabel="New event" style={styles.headerBtn}>
          <Ionicons name="add-circle" size={28} color={colors.primary} />
        </Pressable>
      ),
    });
  }, [navigation, colors.primary]);

  if (loading || (error && !data)) {
    return <CenteredState error={error} onRetry={refresh} />;
  }

  return (
    <FlatList
      data={events}
      keyExtractor={(e) => e.id}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { refresh(); invitesReq.refresh(); }} tintColor={colors.primary} />}
      ListHeaderComponent={
        <>
        {invitesCount ? (
          <Pressable
            onPress={() => router.push('/invites')}
            style={[styles.invites, { backgroundColor: colors.primarySoft }]}
            accessibilityLabel="View invites"
          >
            <Ionicons name="mail-unread-outline" size={20} color={colors.primary} />
            <Text style={[styles.invitesText, { color: colors.primary }]}>
              {invitesCount} pending {invitesCount === 1 ? 'invite' : 'invites'}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.primary} />
          </Pressable>
        ) : null}
        {events.length ? (
          <Card style={styles.summary}>
            <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
              Hi {user?.name?.split(' ')[0] || 'there'} · spent across {events.length} {events.length === 1 ? 'event' : 'events'}
            </Text>
            <Text style={[styles.summaryValue, { color: colors.text }]}>{formatMoney(grandTotal, user?.currency)}</Text>
          </Card>
        ) : null}
        </>
      }
      renderItem={({ item }) => <EventCard event={item} currency={user?.currency} />}
      ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
      ListEmptyComponent={
        <EmptyState
          icon="calendar-outline"
          title="No events yet"
          message="Create an event, add the people involved, and start logging what each of them spends."
          action={<Button title="Create event" icon="add" onPress={() => router.push('/event/new')} />}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  headerBtn: { paddingHorizontal: spacing.lg },
  list: { padding: spacing.lg, paddingBottom: 110, flexGrow: 1 },
  invites: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, marginBottom: spacing.lg },
  invitesText: { flex: 1, fontSize: font.body, fontWeight: '600' },
  summary: { padding: spacing.lg, gap: spacing.xs, marginBottom: spacing.lg },
  summaryLabel: { fontSize: font.small },
  summaryValue: { fontSize: font.display - 6, fontWeight: '600' },
  eventCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  eventBody: { flex: 1, gap: 2 },
  eventName: { fontSize: font.body + 1, fontWeight: '600' },
  eventMeta: { fontSize: font.caption + 1 },
  eventRight: { alignItems: 'flex-end', gap: 2 },
  eventTotal: { fontSize: font.body, fontWeight: '700' },
});
