/**
 * Event (route: /event/:id)
 *
 *   The answer to "what did this cost and who spent it" (the owner also gets People
 *   and Edit buttons; people who joined by invite can only read and add expenses):
 *     - total for the event
 *     - spend per person (bar = share of the total), tap to filter the list
 *     - spend per category
 *     - every expense, newest first
 *
 *   Data: GET /events/:id (event + summary) and GET /events/:id/expenses,
 *   both reloaded whenever the screen regains focus.
 */
import { useLayoutEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { useRequest } from '@/hooks/use-request';
import { Button } from '@/components/button';
import { Avatar, Card, CategoryIcon, EmptyState, SectionTitle } from '@/components/bits';
import { CenteredState } from '@/components/screen';
import { getCategory } from '@/lib/categories';
import { formatDate, formatMoney } from '@/lib/format';
import { font, radius, spacing } from '@/theme';

/** Horizontal share bar, 0..100. */
function ShareBar({ percent, color }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.bar, { backgroundColor: colors.surfaceAlt }]}>
      <View style={[styles.barFill, { width: `${Math.max(percent, percent > 0 ? 2 : 0)}%`, backgroundColor: color }]} />
    </View>
  );
}

/** One expense row. */
function ExpenseRow({ expense, personName, currency }) {
  const { colors } = useTheme();
  return (
    <>
      <Pressable
        onPress={() => router.push(`/expense/${expense.id}`)}
        style={({ pressed }) => [styles.expense, pressed && { backgroundColor: colors.surfaceAlt }]}
      >
        <CategoryIcon category={expense.category} size={40} />
        <View style={styles.flex}>
          <Text style={[styles.expenseTitle, { color: colors.text }]} numberOfLines={1}>
            {expense.title}
          </Text>
          <Text style={[styles.expenseMeta, { color: colors.textMuted }]} numberOfLines={1}>
            {personName} · {formatDate(expense.date)}
          </Text>
        </View>
        <View style={styles.expenseRight}>
          <Text style={[styles.expenseAmount, { color: colors.text }]}>{formatMoney(expense.amount, currency)}</Text>
          <View style={styles.badges}>
            {expense.bill ? <Ionicons name="receipt-outline" size={13} color={colors.textFaint} /> : null}
            {expense.notes ? <Ionicons name="document-text-outline" size={13} color={colors.textFaint} /> : null}
          </View>
        </View>
      </Pressable>
    </>
  );
}

export default function EventScreen() {
  const { id } = useLocalSearchParams();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const { user } = useAuth();
  const currency = user?.currency;

  const eventReq = useRequest(`/events/${id}`);
  const expensesReq = useRequest(`/events/${id}/expenses`);
  const [personFilter, setPersonFilter] = useState(null);

  const event = eventReq.data?.event;
  const summary = eventReq.data?.summary;
  const expenses = expensesReq.data?.expenses || [];

  const names = useMemo(() => Object.fromEntries((event?.people || []).map((p) => [p.id, p.name])), [event]);
  const visible = personFilter ? expenses.filter((e) => e.paidBy === personFilter) : expenses;

  // Header: event name plus People and Edit shortcuts.
  useLayoutEffect(() => {
    navigation.setOptions({
      title: event?.name || '',
      headerRight: () =>
        event?.role !== 'owner' ? null : (
        <View style={styles.headerActions}>
          <Pressable hitSlop={8} onPress={() => router.push(`/event/${id}/people`)} accessibilityLabel="People">
            <Ionicons name="people-outline" size={22} color={colors.text} />
          </Pressable>
          <Pressable hitSlop={8} onPress={() => router.push(`/event/${id}/edit`)} accessibilityLabel="Edit event">
            <Ionicons name="create-outline" size={22} color={colors.text} />
          </Pressable>
        </View>
      ),
    });
  }, [navigation, event?.name, event?.role, id, colors.text]);

  const refresh = () => {
    eventReq.refresh();
    expensesReq.refresh();
  };

  if (eventReq.loading || (eventReq.error && !event)) {
    return <CenteredState error={eventReq.error} onRetry={refresh} />;
  }

  /** Go to add-expense, or to People first if nobody has been added yet. */
  const addExpense = () => {
    if (!event.people.length && event.role === 'owner') router.push(`/event/${id}/people`);
    else router.push({ pathname: '/expense/new', params: { eventId: id } });
  };

  const header = (
    <View style={styles.headerContent}>
      <Card style={styles.totalCard}>
        <Text style={[styles.totalLabel, { color: colors.textMuted }]}>Total spent</Text>
        <Text style={[styles.totalValue, { color: colors.text }]}>{formatMoney(summary.total, currency)}</Text>
        <Text style={[styles.totalMeta, { color: colors.textMuted }]}>
          {formatDate(event.date)} · {summary.count} {summary.count === 1 ? 'expense' : 'expenses'} · {event.people.length}{' '}
          {event.people.length === 1 ? 'person' : 'people'}
        </Text>
        {event.description ? <Text style={[styles.description, { color: colors.textMuted }]}>{event.description}</Text> : null}
      </Card>

      {event.people.length ? (
        <View style={styles.group}>
          <SectionTitle right={personFilter ? <Text onPress={() => setPersonFilter(null)} style={[styles.clear, { color: colors.primary }]}>Show all</Text> : null}>
            By person
          </SectionTitle>
          <Card>
            {summary.byPerson.map((p, i) => {
              const active = personFilter === p.personId;
              return (
                <Pressable
                  key={p.personId}
                  onPress={() => setPersonFilter(active ? null : p.personId)}
                  style={[
                    styles.personRow,
                    i < summary.byPerson.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
                    active && { backgroundColor: colors.primarySoft },
                  ]}
                >
                  <Avatar name={p.name} size={34} />
                  <View style={styles.flex}>
                    <View style={styles.personTop}>
                      <Text style={[styles.personName, { color: colors.text }]} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={[styles.personAmount, { color: colors.text }]}>{formatMoney(p.total, currency)}</Text>
                    </View>
                    <ShareBar percent={p.percent} color={colors.primary} />
                    <Text style={[styles.personMeta, { color: colors.textFaint }]}>
                      {p.percent}% · {p.count} {p.count === 1 ? 'expense' : 'expenses'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </Card>
        </View>
      ) : null}

      {summary.byCategory.length ? (
        <View style={styles.group}>
          <SectionTitle>By category</SectionTitle>
          <Card style={styles.catCard}>
            {summary.byCategory.map((c) => (
              <View key={c.category} style={styles.catRow}>
                <CategoryIcon category={c.category} size={32} />
                <View style={styles.flex}>
                  <View style={styles.personTop}>
                    <Text style={[styles.catName, { color: colors.text }]}>{c.label}</Text>
                    <Text style={[styles.catAmount, { color: colors.text }]}>{formatMoney(c.total, currency)}</Text>
                  </View>
                  <ShareBar percent={c.percent} color={getCategory(c.category).color} />
                </View>
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      <SectionTitle>{personFilter ? `Expenses by ${names[personFilter]}` : 'Expenses'}</SectionTitle>
    </View>
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <FlatList
        data={visible}
        keyExtractor={(e) => e.id}
        ListHeaderComponent={header}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={eventReq.refreshing || expensesReq.refreshing} onRefresh={refresh} tintColor={colors.primary} />}
        renderItem={({ item, index }) => (
          <View
            style={[
              styles.expenseWrap,
              { backgroundColor: colors.surface, borderColor: colors.border },
              index === 0 && styles.first,
              index === visible.length - 1 && styles.last,
            ]}
          >
            <ExpenseRow expense={item} personName={names[item.paidBy] || 'Unknown'} currency={currency} />
          </View>
        )}
        ListEmptyComponent={
          expensesReq.loading ? null : (
            <EmptyState
              icon="receipt-outline"
              title={event.people.length ? 'No expenses yet' : 'Add people first'}
              message={
                event.people.length
                  ? 'Log what each person spends and the totals update here.'
                  : 'Add the people involved in this event, then log their expenses.'
              }
            />
          )
        }
      />
      <View style={[styles.fabWrap, { backgroundColor: colors.background, borderTopColor: colors.border }]}>
        <Button title={event.people.length ? 'Add expense' : 'Add people'} icon={event.people.length ? 'add' : 'person-add-outline'} onPress={addExpense} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerActions: { flexDirection: 'row', gap: spacing.lg + 2, paddingHorizontal: spacing.xs },
  list: { padding: spacing.lg, paddingBottom: spacing.xxl },
  headerContent: { gap: spacing.xl, marginBottom: spacing.sm },
  totalCard: { padding: spacing.lg + 2, gap: spacing.xs },
  totalLabel: { fontSize: font.small },
  totalValue: { fontSize: font.display + 4, fontWeight: '700', letterSpacing: -0.5 },
  totalMeta: { fontSize: font.small },
  description: { fontSize: font.body, marginTop: spacing.sm, lineHeight: 21 },
  group: { gap: spacing.sm },
  clear: { fontSize: font.small, fontWeight: '600' },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  personTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm },
  personName: { flex: 1, fontSize: font.body, fontWeight: '600' },
  personAmount: { fontSize: font.body, fontWeight: '700' },
  personMeta: { fontSize: font.caption, marginTop: 4 },
  bar: { height: 6, borderRadius: radius.pill, overflow: 'hidden', marginTop: 6 },
  barFill: { height: '100%', borderRadius: radius.pill },
  catCard: { padding: spacing.md, gap: spacing.md },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  catName: { flex: 1, fontSize: font.small + 1, fontWeight: '500' },
  catAmount: { fontSize: font.small + 1, fontWeight: '600' },
  expenseWrap: { borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  first: { borderTopWidth: StyleSheet.hairlineWidth, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  expense: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  expenseTitle: { fontSize: font.body, fontWeight: '600' },
  expenseMeta: { fontSize: font.caption + 1, marginTop: 2 },
  expenseRight: { alignItems: 'flex-end', gap: 4 },
  expenseAmount: { fontSize: font.body, fontWeight: '700' },
  badges: { flexDirection: 'row', gap: 4, minHeight: 13 },
  fabWrap: { padding: spacing.lg, paddingBottom: spacing.xl, borderTopWidth: StyleSheet.hairlineWidth },
});
