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
import { EventImage } from '@/components/group-photo';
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

/** Two-option segmented toggle. `options` is [{ key, label }]. */
function Segmented({ options, value, onChange }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <Pressable
            key={opt.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.key)}
            style={[styles.segmentItem, active && { backgroundColor: colors.surface }]}
          >
            <Text style={[styles.segmentText, { color: active ? colors.text : colors.textMuted }]}>{opt.label}</Text>
          </Pressable>
        );
      })}
    </View>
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
  const [view, setView] = useState('person'); // which breakdown the toggle shows
  const [personFilter, setPersonFilter] = useState(null);
  const [categoryFilter, setCategoryFilter] = useState(null);

  const event = eventReq.data?.event;
  const summary = eventReq.data?.summary;
  const expenses = expensesReq.data?.expenses || [];

  // Map person id -> display name, with your own entry shown as "You".
  const names = useMemo(() => Object.fromEntries((event?.people || []).map((p) => [p.id, p.you ? 'You' : p.name])), [event]);
  const myPersonId = useMemo(() => (event?.people || []).find((p) => p.you)?.id, [event]);
  const visible = expenses.filter(
    (e) => (!personFilter || e.paidBy === personFilter) && (!categoryFilter || e.category === categoryFilter),
  );

  // Header: event name plus the settings gear. The owner gets the full
  // management hub (edit, people, invite link, group photo, delete); a member
  // gets their own settings (suggest an invite, leave the event).
  useLayoutEffect(() => {
    navigation.setOptions({
      title: event?.name || '',
      headerRight: () => (
        <View style={styles.headerActions}>
          <Pressable hitSlop={8} onPress={() => router.push(`/event/${id}/settings`)} accessibilityLabel="Event settings">
            <Ionicons name="settings-outline" size={22} color={colors.text} />
          </Pressable>
        </View>
      ),
    });
  }, [navigation, event?.name, id, colors.text]);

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

  // The filter for whichever breakdown is on screen, and how to clear it.
  const activeFilter = view === 'person' ? personFilter : categoryFilter;
  const clearActive = () => (view === 'person' ? setPersonFilter(null) : setCategoryFilter(null));

  // Your own entry sorts first in the by-person breakdown.
  const byPerson = [...summary.byPerson].sort(
    (a, b) => (b.personId === myPersonId ? 1 : 0) - (a.personId === myPersonId ? 1 : 0),
  );

  const activeLabels = [
    personFilter && names[personFilter],
    categoryFilter && getCategory(categoryFilter).label,
  ].filter(Boolean);
  const expensesTitle = activeLabels.length ? `Expenses · ${activeLabels.join(' · ')}` : 'Expenses';

  const header = (
    <View style={styles.headerContent}>
      <View style={styles.photoWrap}>
        <EventImage event={event} size={76} />
      </View>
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
          <View style={styles.breakdownHead}>
            <Segmented
              options={[
                { key: 'person', label: 'By person' },
                { key: 'category', label: 'By category' },
              ]}
              value={view}
              onChange={setView}
            />
            {activeFilter ? (
              <Text onPress={clearActive} style={[styles.clear, { color: colors.primary }]}>
                Show all
              </Text>
            ) : null}
          </View>

          {view === 'person' ? (
            <Card>
              {byPerson.map((p, i) => {
                const active = personFilter === p.personId;
                return (
                  <Pressable
                    key={p.personId}
                    onPress={() => setPersonFilter(active ? null : p.personId)}
                    style={[
                      styles.personRow,
                      i < byPerson.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
                      active && { backgroundColor: colors.primarySoft },
                    ]}
                  >
                    <Avatar name={p.name} size={34} />
                    <View style={styles.flex}>
                      <View style={styles.personTop}>
                        <Text style={[styles.personName, { color: colors.text }]} numberOfLines={1}>
                          {names[p.personId] || p.name}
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
          ) : summary.byCategory.length ? (
            <Card style={styles.catCard}>
              {summary.byCategory.map((c) => {
                const active = categoryFilter === c.category;
                return (
                  <Pressable
                    key={c.category}
                    onPress={() => setCategoryFilter(active ? null : c.category)}
                    style={[styles.catRow, active && { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}
                  >
                    <CategoryIcon category={c.category} size={32} />
                    <View style={styles.flex}>
                      <View style={styles.personTop}>
                        <Text style={[styles.catName, { color: colors.text }]}>{c.label}</Text>
                        <Text style={[styles.catAmount, { color: colors.text }]}>{formatMoney(c.total, currency)}</Text>
                      </View>
                      <ShareBar percent={c.percent} color={getCategory(c.category).color} />
                    </View>
                  </Pressable>
                );
              })}
            </Card>
          ) : (
            <Card style={styles.catCard}>
              <Text style={[styles.emptyNote, { color: colors.textFaint }]}>No expenses yet.</Text>
            </Card>
          )}
        </View>
      ) : null}

      <SectionTitle>{expensesTitle}</SectionTitle>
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
  photoWrap: { alignItems: 'center', marginBottom: -spacing.md },
  totalCard: { padding: spacing.lg + 2, gap: spacing.xs },
  totalLabel: { fontSize: font.small },
  totalValue: { fontSize: font.display + 4, fontWeight: '700', letterSpacing: -0.5 },
  totalMeta: { fontSize: font.small },
  description: { fontSize: font.body, marginTop: spacing.sm, lineHeight: 21 },
  group: { gap: spacing.sm },
  breakdownHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  segment: { flex: 1, flexDirection: 'row', padding: 3, gap: 3, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm, borderRadius: radius.sm },
  segmentText: { fontSize: font.small, fontWeight: '600' },
  clear: { fontSize: font.small, fontWeight: '600' },
  emptyNote: { fontSize: font.small, textAlign: 'center', paddingVertical: spacing.sm },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  personTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm },
  personName: { flex: 1, fontSize: font.body, fontWeight: '600' },
  personAmount: { fontSize: font.body, fontWeight: '700' },
  personMeta: { fontSize: font.caption, marginTop: 4 },
  bar: { height: 6, borderRadius: radius.pill, overflow: 'hidden', marginTop: 6 },
  barFill: { height: '100%', borderRadius: radius.pill },
  catCard: { padding: spacing.md, gap: spacing.sm },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.xs },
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
