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
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { useRequest } from '@/hooks/use-request';
import { Button } from '@/components/button';
import { Avatar, Card, CategoryIcon, EmptyState, SectionTitle } from '@/components/bits';
import { EventImage } from '@/components/group-photo';
import { CenteredState } from '@/components/screen';
import { scanBill } from '@/components/bill';
import { BottomNav, BOTTOM_NAV_HEIGHT } from '@/components/bottom-nav';
import { alert } from '@/lib/alert';
import { getCategory } from '@/lib/categories';
import { buildEventCsv, buildEventPdfHtml, copyCsv, csvFilename, downloadCsv, exportPdf } from '@/lib/export';
import { formatDate, formatMoney } from '@/lib/format';
import { setPendingBill } from '@/lib/pending-bill';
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

/**
 * Vertical bar chart. Each datum: { key, label, value, overlay? }.
 * `overlay` draws a lighter segment on top of the bar (your share of that bar).
 */
function VerticalBars({ data, color, overlayColor }) {
  const { colors } = useTheme();
  const CHART_H = 140;
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <View style={styles.chart}>
      <View style={styles.chartGrid} pointerEvents="none">
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.chartGridLine, { borderColor: colors.border }]} />
        ))}
      </View>
      <View style={[styles.chartBarsRow, { height: CHART_H }]}>
        {data.map((d) => {
          const h = Math.max((d.value / max) * CHART_H, d.value > 0 ? 6 : 0);
          const overH = d.overlay != null ? Math.min((d.overlay / max) * CHART_H, h) : 0;
          return (
            <View key={d.key} style={styles.chartCol}>
              <View style={[styles.chartBar, { height: h, backgroundColor: color || colors.primary }]}>
                {overH ? (
                  <View style={[styles.chartBarOverlay, { height: overH, backgroundColor: overlayColor || colors.primarySoft }]} />
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
      <View style={styles.chartLabelRow}>
        {data.map((d) => (
          <Text key={d.key} style={[styles.chartLabel, { color: colors.textMuted }]} numberOfLines={1}>
            {d.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Big stat card with a colored left stripe, label and value. */
function StatCard({ label, value, meta, color }) {
  const { colors } = useTheme();
  const tone = color || colors.primary;
  return (
    <View style={[styles.statCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={[styles.statStripe, { backgroundColor: tone }]} />
      <View style={styles.flex}>
        <Text style={[styles.statLabel, { color: colors.textMuted }]}>{label}</Text>
        <Text style={[styles.statValue, { color: tone }]} numberOfLines={1}>{value}</Text>
        {meta ? <Text style={[styles.statMeta, { color: colors.textMuted }]}>{meta}</Text> : null}
      </View>
    </View>
  );
}

/**
 * Full-screen bottom sheet that slides up. Shows a title + subtitle header and
 * whatever `children` the caller wants (chart, stats, list). X button closes.
 */
function ChartSheet({ visible, onClose, title, subtitle, children }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.sheetBackdrop, { backgroundColor: colors.background }]}>
        <View
          style={[
            styles.sheetCard,
            { backgroundColor: colors.surface, paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom },
          ]}
        >
          <View style={styles.sheetHead}>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              style={({ pressed }) => [
                styles.sheetIconBtn,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons name="close" size={18} color={colors.text} />
            </Pressable>
            <View style={[styles.sheetIconBtn, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
              <Ionicons name="help-outline" size={18} color={colors.text} />
            </View>
          </View>
          <View style={styles.sheetTitleBlock}>
            <Text style={[styles.sheetTitle, { color: colors.text }]} numberOfLines={1}>{title}</Text>
            {subtitle ? <Text style={[styles.sheetSubtitle, { color: colors.textMuted }]} numberOfLines={1}>{subtitle}</Text> : null}
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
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

/** Horizontally scrollable pill tabs. `options` is [{ key, label, icon? }]. */
function Tabs({ options, value, onChange }) {
  const { colors } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.tabsRow}
    >
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <Pressable
            key={opt.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.key)}
            style={[
              styles.tabPill,
              {
                backgroundColor: active ? colors.primary : colors.surface,
                borderColor: active ? colors.primary : colors.border,
              },
            ]}
          >
            {opt.icon ? (
              <Ionicons name={opt.icon} size={14} color={active ? colors.primaryText : colors.textMuted} />
            ) : null}
            <Text style={[styles.tabPillText, { color: active ? colors.primaryText : colors.text }]}>{opt.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Compact two-choice toggle (used for Totals' month vs all-time). */
function SubToggle({ options, value, onChange }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <Pressable
            key={opt.key}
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
  const [view, setView] = useState('person'); // which breakdown tab is active
  const [personFilter, setPersonFilter] = useState(null);
  const [categoryFilter, setCategoryFilter] = useState(null);
  const [totalsRange, setTotalsRange] = useState('month'); // 'month' | 'all'
  const [chartSheet, setChartSheet] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [scanning, setScanning] = useState(false);
  // Collapse the floating buttons to icon-only on scroll down; expand on
  // scroll up. A small deadband keeps rubber-band scrolls from flickering.
  // `fabAnim` drives a smooth tween (1 = expanded, 0 = collapsed) that the
  // pills interpolate for label width, opacity and gap.
  const [collapsed, setCollapsed] = useState(false);
  const lastScroll = useRef(0);
  const fabAnim = useMemo(() => new Animated.Value(1), []);
  useEffect(() => {
    Animated.timing(fabAnim, {
      toValue: collapsed ? 0 : 1,
      duration: 200,
      useNativeDriver: false,
    }).start();
  }, [collapsed, fabAnim]);
  const labelStyle = {
    opacity: fabAnim,
    maxWidth: fabAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 140] }),
    marginLeft: fabAnim.interpolate({ inputRange: [0, 1], outputRange: [0, spacing.sm] }),
  };
  const onScroll = (e) => {
    const y = e.nativeEvent.contentOffset.y;
    const dy = y - lastScroll.current;
    if (y < 24) setCollapsed(false);
    else if (dy > 6) setCollapsed(true);
    else if (dy < -6) setCollapsed(false);
    lastScroll.current = y;
  };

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

  /** Shoot a photo of a bill, stash it, then jump into the add-expense form. */
  const scanAndAdd = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const bill = await scanBill();
      if (bill) {
        setPendingBill(bill);
        router.push({ pathname: '/expense/new', params: { eventId: id } });
      }
    } catch (err) {
      alert('Could not open camera', err?.message || 'Please try again.');
    } finally {
      setScanning(false);
    }
  };

  // The filter for whichever breakdown is on screen, and how to clear it.
  const activeFilter = view === 'person' ? personFilter : categoryFilter;
  const clearActive = () => (view === 'person' ? setPersonFilter(null) : setCategoryFilter(null));

  // Your own entry sorts first in the by-person breakdown.
  const byPerson = [...summary.byPerson].sort(
    (a, b) => (b.personId === myPersonId ? 1 : 0) - (a.personId === myPersonId ? 1 : 0),
  );

  // Month-wise totals, newest first, with share of the event total; also tracks
  // the current person's spend for each month (used by the chart overlay).
  const byMonth = (() => {
    const map = new Map();
    for (const e of expenses) {
      const d = new Date(e.date);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
      const short = d.toLocaleDateString(undefined, { month: 'short' }).toUpperCase();
      const cur = map.get(key) || { key, label, short, total: 0, count: 0, mine: 0 };
      const amt = Number(e.amount) || 0;
      cur.total += amt;
      cur.count += 1;
      if (e.paidBy === myPersonId) cur.mine += amt;
      map.set(key, cur);
    }
    return [...map.values()]
      .map((m) => ({ ...m, percent: summary.total ? Math.round((m.total / summary.total) * 100) : 0 }))
      .sort((a, b) => a.key.localeCompare(b.key));
  })();

  // Your share across the whole event (for the stat cards).
  const myTotal = summary.byPerson.find((p) => p.personId === myPersonId)?.total || 0;
  const myPercent = summary.total ? Math.round((myTotal / summary.total) * 100) : 0;
  const topCategory = summary.byCategory[0];

  // Chart data and sheet content for the current tab.
  const sheetCfg = (() => {
    if (view === 'exports') {
      return { subtitle: 'Download your event data', chartData: [], stats: [] };
    }
    if (view === 'category') {
      return {
        subtitle: 'Spend by category',
        chartData: summary.byCategory.map((c) => ({ key: c.category, label: c.label.split(' ')[0].slice(0, 6), value: c.total })),
        stats: [
          { label: 'Total spent', value: formatMoney(summary.total, currency), meta: `${summary.byCategory.length} ${summary.byCategory.length === 1 ? 'category' : 'categories'}` },
          topCategory
            ? { label: 'Top category', value: topCategory.label, meta: `${formatMoney(topCategory.total, currency)} · ${topCategory.percent}%`, color: getCategory(topCategory.category).color }
            : null,
        ].filter(Boolean),
      };
    }
    if (view === 'totals') {
      return {
        subtitle: 'Month-wise group spending',
        chartData: byMonth.slice(-6).map((m) => ({ key: m.key, label: m.short, value: m.total, overlay: m.mine })),
        stats: [
          { label: 'Total spent', value: formatMoney(summary.total, currency), meta: `${summary.count} ${summary.count === 1 ? 'expense' : 'expenses'}` },
          { label: 'Your share', value: formatMoney(myTotal, currency), meta: `${myPercent}% of group spending` },
        ],
      };
    }
    return {
      subtitle: 'Spend by person',
      chartData: byPerson.map((p) => ({
        key: p.personId,
        label: (names[p.personId] || p.name).split(' ')[0].slice(0, 6),
        value: p.total,
        overlay: p.personId === myPersonId ? p.total : 0,
      })),
      stats: [
        { label: 'Total spent', value: formatMoney(summary.total, currency), meta: `${summary.count} ${summary.count === 1 ? 'expense' : 'expenses'}` },
        { label: 'Your share', value: formatMoney(myTotal, currency), meta: `${myPercent}% of group spending` },
      ],
    };
  })();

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
          <Tabs
            options={[
              { key: 'person', label: 'By person', icon: 'people-outline' },
              { key: 'category', label: 'By category', icon: 'pricetags-outline' },
              { key: 'totals', label: 'Totals', icon: 'stats-chart-outline' },
              { key: 'exports', label: 'Exports', icon: 'download-outline' },
            ]}
            value={null}
            onChange={(k) => {
              setView(k);
              setChartSheet(true);
            }}
          />
          {activeFilter ? (
            <View style={styles.filterRow}>
              <Text style={[styles.filterLabel, { color: colors.textMuted }]}>
                Filtered: {personFilter ? names[personFilter] : ''}{personFilter && categoryFilter ? ' · ' : ''}{categoryFilter ? getCategory(categoryFilter).label : ''}
              </Text>
              <Text onPress={clearActive} style={[styles.clear, { color: colors.primary }]}>
                Show all
              </Text>
            </View>
          ) : null}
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
        onScroll={onScroll}
        scrollEventThrottle={16}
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
      <View pointerEvents="box-none" style={styles.fabWrap}>
        {event.people.length ? (
          <Pressable
            onPress={scanAndAdd}
            disabled={scanning}
            accessibilityRole="button"
            accessibilityLabel="Scan a bill"
            style={({ pressed }) => [
              styles.fabPill,
              { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth },
              (pressed || scanning) && { opacity: 0.75 },
            ]}
          >
            <Ionicons name="camera-outline" size={18} color={colors.text} />
            <Animated.View style={[styles.fabLabel, labelStyle]}>
              <Text style={[styles.fabPillText, { color: colors.text }]} numberOfLines={1}>
                {scanning ? 'Scanning…' : 'Scan'}
              </Text>
            </Animated.View>
          </Pressable>
        ) : null}
        <Pressable
          onPress={addExpense}
          accessibilityRole="button"
          accessibilityLabel={event.people.length ? 'Add expense' : 'Add people'}
          style={({ pressed }) => [
            styles.fabPill,
            { backgroundColor: colors.primary },
            pressed && { opacity: 0.85 },
          ]}
        >
          <Ionicons name={event.people.length ? 'add' : 'person-add-outline'} size={18} color={colors.primaryText} />
          <Animated.View style={[styles.fabLabel, labelStyle]}>
            <Text style={[styles.fabPillText, { color: colors.primaryText }]} numberOfLines={1}>
              {event.people.length ? 'Add expense' : 'Add people'}
            </Text>
          </Animated.View>
        </Pressable>
      </View>
      <BottomNav active="events" />

      <ChartSheet
        visible={chartSheet}
        onClose={() => setChartSheet(false)}
        title={event.name}
        subtitle={sheetCfg.subtitle}
      >
        {sheetCfg.chartData.length ? (
          <View style={styles.sheetChartWrap}>
            <VerticalBars data={sheetCfg.chartData} />
          </View>
        ) : null}

        {sheetCfg.stats.length ? (
          <View style={styles.statRow}>
            {sheetCfg.stats.map((s) => (
              <StatCard key={s.label} label={s.label} value={s.value} meta={s.meta} color={s.color} />
            ))}
          </View>
        ) : null}

        {view === 'person' ? (
          <Card style={styles.breakdownCard}>
            {byPerson.map((p, i) => {
              const active = personFilter === p.personId;
              return (
                <Pressable
                  key={p.personId}
                  onPress={() => {
                    setPersonFilter(active ? null : p.personId);
                    setChartSheet(false);
                  }}
                  style={({ pressed }) => [
                    styles.personRow,
                    i < byPerson.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
                    (active || pressed) && { backgroundColor: colors.surfaceAlt },
                  ]}
                >
                  <Avatar name={p.name} size={40} />
                  <View style={styles.flex}>
                    <View style={styles.personTop}>
                      <Text style={[styles.personName, { color: colors.text }]} numberOfLines={1}>
                        {names[p.personId] || p.name}
                      </Text>
                      <Text style={[styles.personAmount, { color: colors.text }]}>{formatMoney(p.total, currency)}</Text>
                    </View>
                    <ShareBar percent={p.percent} color={colors.primary} />
                    <Text style={[styles.personMeta, { color: colors.textMuted }]}>
                      {p.percent}% · {p.count} {p.count === 1 ? 'expense' : 'expenses'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </Card>
        ) : null}

        {view === 'category' ? (
          summary.byCategory.length ? (
            <Card style={styles.breakdownCard}>
              {summary.byCategory.map((c, i) => {
                const active = categoryFilter === c.category;
                return (
                  <Pressable
                    key={c.category}
                    onPress={() => {
                      setCategoryFilter(active ? null : c.category);
                      setChartSheet(false);
                    }}
                    style={({ pressed }) => [
                      styles.personRow,
                      i < summary.byCategory.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
                      (active || pressed) && { backgroundColor: colors.surfaceAlt },
                    ]}
                  >
                    <CategoryIcon category={c.category} size={40} />
                    <View style={styles.flex}>
                      <View style={styles.personTop}>
                        <Text style={[styles.personName, { color: colors.text }]} numberOfLines={1}>
                          {c.label}
                        </Text>
                        <Text style={[styles.personAmount, { color: colors.text }]}>{formatMoney(c.total, currency)}</Text>
                      </View>
                      <ShareBar percent={c.percent} color={getCategory(c.category).color} />
                      <Text style={[styles.personMeta, { color: colors.textMuted }]}>{c.percent}% of total</Text>
                    </View>
                  </Pressable>
                );
              })}
            </Card>
          ) : (
            <Card style={styles.catCard}>
              <Text style={[styles.emptyNote, { color: colors.textFaint }]}>No expenses yet.</Text>
            </Card>
          )
        ) : null}

        {view === 'totals' ? (
          <View style={styles.group}>
            <SubToggle
              options={[
                { key: 'month', label: 'Month-wise' },
                { key: 'all', label: 'All time' },
              ]}
              value={totalsRange}
              onChange={setTotalsRange}
            />
            {totalsRange === 'all' ? (
              <Card style={styles.breakdownCard}>
                <View style={styles.totalsAllRow}>
                  <View style={styles.flex}>
                    <Text style={[styles.totalsAllLabel, { color: colors.textMuted }]}>All-time total</Text>
                    <Text style={[styles.totalsAllValue, { color: colors.text }]}>
                      {formatMoney(summary.total, currency)}
                    </Text>
                    <Text style={[styles.personMeta, { color: colors.textMuted }]}>
                      {summary.count} {summary.count === 1 ? 'expense' : 'expenses'} · {event.people.length}{' '}
                      {event.people.length === 1 ? 'person' : 'people'}
                    </Text>
                  </View>
                  <View style={[styles.round48, { backgroundColor: colors.primarySoft }]}>
                    <Ionicons name="infinite-outline" size={22} color={colors.primary} />
                  </View>
                </View>
              </Card>
            ) : byMonth.length ? (
              <Card style={styles.breakdownCard}>
                {[...byMonth].reverse().map((m, i, arr) => (
                  <View
                    key={m.key}
                    style={[
                      styles.personRow,
                      i < arr.length - 1 && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: colors.border,
                      },
                    ]}
                  >
                    <View style={[styles.round48, { backgroundColor: colors.surfaceAlt }]}>
                      <Ionicons name="calendar-outline" size={20} color={colors.textMuted} />
                    </View>
                    <View style={styles.flex}>
                      <View style={styles.personTop}>
                        <Text style={[styles.personName, { color: colors.text }]} numberOfLines={1}>
                          {m.label}
                        </Text>
                        <Text style={[styles.personAmount, { color: colors.text }]}>
                          {formatMoney(m.total, currency)}
                        </Text>
                      </View>
                      <ShareBar percent={m.percent} color={colors.primary} />
                      <Text style={[styles.personMeta, { color: colors.textMuted }]}>
                        {m.percent}% · {m.count} {m.count === 1 ? 'expense' : 'expenses'}
                      </Text>
                    </View>
                  </View>
                ))}
              </Card>
            ) : (
              <Card style={styles.catCard}>
                <Text style={[styles.emptyNote, { color: colors.textFaint }]}>No expenses yet.</Text>
              </Card>
            )}
          </View>
        ) : null}

        {view === 'exports' ? (
          <View style={styles.group}>
            <Card style={styles.exportsCard}>
              <View style={[styles.round48, { backgroundColor: colors.primarySoft }]}>
                <Ionicons name="document-text-outline" size={22} color={colors.primary} />
              </View>
              <Text style={[styles.exportsTitle, { color: colors.text }]}>
                {expenses.length ? 'Download this event' : 'Nothing to export yet'}
              </Text>
              <Text style={[styles.exportsMessage, { color: colors.textMuted }]}>
                {expenses.length
                  ? `${expenses.length} ${
                      expenses.length === 1 ? 'expense' : 'expenses'
                    } with totals by person and by category. CSV opens in Excel, Numbers or Google Sheets; PDF is formatted for printing.`
                  : 'Add some expenses to this event and you’ll be able to download them here.'}
              </Text>
              <View style={styles.exportsActions}>
                <Button
                  title="Download CSV"
                  icon="download-outline"
                  loading={exporting}
                  disabled={!expenses.length || exportingPdf}
                  onPress={async () => {
                    setExporting(true);
                    try {
                      const text = buildEventCsv(event, expenses, names);
                      const filename = csvFilename(event);
                      const result = await downloadCsv(filename, text);
                      if (result === 'downloaded') {
                        alert('Download started', filename);
                      } else if (result === 'copied') {
                        alert('Copied to clipboard', 'Paste it into a spreadsheet to save.');
                      }
                    } catch (err) {
                      alert('Export failed', err?.message || 'Please try again.');
                    } finally {
                      setExporting(false);
                    }
                  }}
                />
                <Button
                  title="Download PDF"
                  icon="print-outline"
                  variant="secondary"
                  loading={exportingPdf}
                  disabled={!expenses.length || exporting}
                  onPress={async () => {
                    setExportingPdf(true);
                    try {
                      const html = buildEventPdfHtml(event, expenses, names, currency);
                      const result = await exportPdf(event, html);
                      if (result === 'blocked') {
                        alert(
                          'Pop-up blocked',
                          'Allow pop-ups for this site so the print preview can open.',
                        );
                      } else if (result === 'unsupported') {
                        alert(
                          'Not available here',
                          'PDF export opens the browser print dialog. Open this event on the web app to save as PDF.',
                        );
                      }
                    } catch (err) {
                      alert('Export failed', err?.message || 'Please try again.');
                    } finally {
                      setExportingPdf(false);
                    }
                  }}
                />
                <Button
                  title="Copy CSV to clipboard"
                  icon="copy-outline"
                  variant="ghost"
                  disabled={!expenses.length || exporting || exportingPdf}
                  onPress={async () => {
                    try {
                      await copyCsv(buildEventCsv(event, expenses, names));
                      alert('Copied to clipboard', 'Paste it into a spreadsheet to save.');
                    } catch (err) {
                      alert('Could not copy', err?.message || 'Please try again.');
                    }
                  }}
                />
              </View>
            </Card>
          </View>
        ) : null}
      </ChartSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerActions: { flexDirection: 'row', gap: spacing.lg + 2, paddingHorizontal: spacing.xs },
  list: { padding: spacing.lg, paddingBottom: BOTTOM_NAV_HEIGHT + 72 },
  headerContent: { gap: spacing.xl, marginBottom: spacing.sm },
  photoWrap: { alignItems: 'center', marginBottom: -spacing.md },
  totalCard: { padding: spacing.lg + 2, gap: spacing.xs },
  totalLabel: { fontSize: font.small },
  totalValue: { fontSize: font.display + 4, fontWeight: '700', letterSpacing: -0.5 },
  totalMeta: { fontSize: font.small },
  description: { fontSize: font.body, marginTop: spacing.sm, lineHeight: 21 },
  group: { gap: spacing.md },
  tabsRow: { flexDirection: 'row', gap: spacing.sm, paddingVertical: 2 },
  tabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm + 1,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tabPillText: { fontSize: font.small, fontWeight: '600' },
  filterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, paddingHorizontal: spacing.xs },
  filterLabel: { flex: 1, fontSize: font.small, fontWeight: '500' },
  segment: { flexDirection: 'row', padding: 4, gap: 4, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, alignSelf: 'flex-start' },
  segmentItem: { alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.pill },
  segmentText: { fontSize: font.small, fontWeight: '600' },
  clear: { fontSize: font.small, fontWeight: '600' },
  round48: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  overviewCard: { padding: spacing.lg, gap: spacing.lg },
  sheetBackdrop: { flex: 1, alignItems: 'center' },
  sheetCard: {
    flex: 1,
    width: '100%',
    maxWidth: 560,
    paddingHorizontal: spacing.lg,
  },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetIconBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  sheetTitleBlock: { gap: 4, marginTop: spacing.xl },
  sheetTitle: { fontSize: font.heading, fontWeight: '700', letterSpacing: -0.4 },
  sheetSubtitle: { fontSize: font.body, fontWeight: '500' },
  sheetBody: { gap: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.xxl },
  sheetChartWrap: { paddingVertical: spacing.md, alignItems: 'center' },
  sheetStats: { gap: spacing.md },
  chart: { gap: spacing.sm, alignSelf: 'stretch', maxWidth: 440, width: '100%' },
  chartGrid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 20, justifyContent: 'space-between' },
  chartGridLine: { borderTopWidth: StyleSheet.hairlineWidth, borderStyle: 'dashed', opacity: 0.5 },
  chartBarsRow: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: spacing.xs },
  chartCol: { flex: 1, alignItems: 'center' },
  chartBar: { width: 28, borderRadius: radius.sm, overflow: 'hidden' },
  chartBarOverlay: { position: 'absolute', top: 0, left: 0, right: 0 },
  chartLabelRow: { flexDirection: 'row', paddingHorizontal: spacing.xs },
  chartLabel: { flex: 1, textAlign: 'center', fontSize: font.caption - 1, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase' },
  statRow: { flexDirection: 'row', gap: spacing.md },
  statCard: { flex: 1, flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.sm + 2, paddingLeft: 0, paddingRight: spacing.sm, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  statStripe: { width: 4, borderTopRightRadius: 2, borderBottomRightRadius: 2 },
  statLabel: { fontSize: font.caption, fontWeight: '600' },
  statValue: { fontSize: font.title + 1, fontWeight: '700', letterSpacing: -0.3, marginTop: 2 },
  statMeta: { fontSize: font.caption, marginTop: 2 },
  totalsAllRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md + 2 },
  totalsAllLabel: { fontSize: font.small, fontWeight: '500' },
  totalsAllValue: { fontSize: font.heading, fontWeight: '700', letterSpacing: -0.3, marginTop: 2 },
  exportsCard: { padding: spacing.xl, alignItems: 'center', gap: spacing.sm },
  exportsTitle: { fontSize: font.body + 1, fontWeight: '600', marginTop: spacing.xs },
  exportsMessage: { fontSize: font.small, textAlign: 'center', lineHeight: 19 },
  exportsActions: { alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.md },
  emptyNote: { fontSize: font.small, textAlign: 'center', paddingVertical: spacing.sm },
  breakdownCard: { paddingVertical: spacing.xs },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md + 2 },
  personTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm },
  personName: { flex: 1, fontSize: font.body, fontWeight: '600', letterSpacing: -0.1 },
  personAmount: { fontSize: font.body + 1, fontWeight: '700', letterSpacing: -0.2 },
  personMeta: { fontSize: font.caption, marginTop: 6, fontWeight: '500' },
  bar: { height: 7, borderRadius: radius.pill, overflow: 'hidden', marginTop: 8 },
  barFill: { height: '100%', borderRadius: radius.pill },
  catCard: { padding: spacing.md, gap: spacing.sm },
  expenseWrap: { borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  first: { borderTopWidth: StyleSheet.hairlineWidth, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  expense: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  expenseTitle: { fontSize: font.body, fontWeight: '600' },
  expenseMeta: { fontSize: font.caption + 1, marginTop: 2 },
  expenseRight: { alignItems: 'flex-end', gap: 4 },
  expenseAmount: { fontSize: font.body, fontWeight: '700' },
  badges: { flexDirection: 'row', gap: 4, minHeight: 13 },
  fabWrap: {
    position: 'absolute',
    right: spacing.lg,
    bottom: BOTTOM_NAV_HEIGHT + spacing.xs,
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  fabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    minWidth: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
  },
  fabLabel: { overflow: 'hidden', justifyContent: 'center' },
  fabPillText: { fontSize: font.small, fontWeight: '700' },
});
