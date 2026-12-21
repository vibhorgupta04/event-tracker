/**
 * Expense details (route: /expense/:id)
 *
 *   A header-style summary — category icon, title, amount and "Added by … on
 *   <date>" — with the bill thumbnail alongside, then who paid, and the notes.
 *   Tapping the bill opens it full screen; the dashed placeholder (editors only)
 *   jumps to Edit to attach one. Edit and Delete are grouped into a pill in the
 *   navigation header, shown only to the person who added the expense and the
 *   event owner (who the backend lets change it).
 */
import { useLayoutEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { useRequest } from '@/hooks/use-request';
import { Avatar, Card, SectionTitle } from '@/components/bits';
import { BillImage } from '@/components/bill';
import { ConfirmModal } from '@/components/confirm-modal';
import { HeaderActions, HeaderIconButton } from '@/components/header-buttons';
import { CenteredState } from '@/components/screen';
import { api } from '@/lib/api';
import { alert } from '@/lib/alert';
import { getCategory } from '@/lib/categories';
import { formatDateLong, formatMoney } from '@/lib/format';
import { font, radius, spacing } from '@/theme';

export default function ExpenseDetails() {
  const { id } = useLocalSearchParams();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const { user } = useAuth();
  const expenseReq = useRequest(`/expenses/${id}`);
  const expense = expenseReq.data?.expense;
  // The event is needed for the payer's name and to know if the viewer owns it.
  const eventReq = useRequest(expense ? `/events/${expense.eventId}` : null);
  const [billOpen, setBillOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Mirrors the backend rule: only whoever added the expense or the event owner
  // may change or delete it. The event's role arrives with eventReq.
  const canEdit = Boolean(expense?.addedBy?.you || eventReq.data?.event.role === 'owner');

  // Delete + Edit on the right, only for those the backend lets change the
  // expense. The back button comes from the root layout.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () =>
        canEdit ? (
          <HeaderActions>
            <HeaderIconButton icon="trash-outline" color={colors.danger} label="Delete expense" onPress={() => setConfirmOpen(true)} />
            <HeaderIconButton icon="create-outline" label="Edit expense" onPress={() => router.push(`/expense/${id}/edit`)} />
          </HeaderActions>
        ) : null,
    });
  }, [navigation, id, colors, canEdit]);

  if (expenseReq.loading || (expenseReq.error && !expense)) {
    return <CenteredState error={expenseReq.error} onRetry={expenseReq.refresh} />;
  }

  const category = getCategory(expense.category);
  const payer = eventReq.data?.event.people.find((p) => p.id === expense.paidBy);
  // We can say "You paid" with certainty when the current user both added it and
  // is the payer; otherwise fall back to the payer's name.
  const payerIsYou = Boolean(expense.addedBy?.you && expense.addedBy?.isPayer);
  const money = formatMoney(expense.amount, user?.currency);
  const isPdfBill = expense.bill?.mimeType === 'application/pdf';

  const doDelete = async () => {
    setDeleting(true);
    try {
      await api.del(`/expenses/${id}`);
      router.back();
    } catch (err) {
      setDeleting(false);
      setConfirmOpen(false);
      alert('Could not delete', err.message);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <Card>
        <View style={styles.summary}>
          <View style={[styles.catSquare, { backgroundColor: category.color + '22' }]}>
            <Ionicons name={category.icon} size={30} color={category.color} />
          </View>

          <View style={styles.summaryMain}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
              {expense.title}
            </Text>
            <Text style={[styles.amount, { color: colors.text }]}>{money}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>
              {category.label} · Added by {expense.addedBy?.you ? 'you' : expense.addedBy?.name} on {formatDateLong(expense.date)}
            </Text>
          </View>

          {expense.bill ? (
            isPdfBill ? (
              <View style={[styles.billBox, styles.billCenter, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                <Ionicons name="document-text-outline" size={26} color={colors.textMuted} />
              </View>
            ) : (
              <Pressable onPress={() => setBillOpen(true)} accessibilityLabel="Open bill">
                <BillImage bill={expense.bill} style={[styles.billBox, { backgroundColor: colors.surfaceAlt }]} />
              </Pressable>
            )
          ) : canEdit ? (
            <Pressable
              onPress={() => router.push(`/expense/${id}/edit`)}
              accessibilityLabel="Add a bill photo"
              style={[styles.billBox, styles.billCenter, styles.billDashed, { borderColor: colors.border }]}
            >
              <Ionicons name="camera-outline" size={24} color={colors.textFaint} />
            </Pressable>
          ) : null}
        </View>

        <View style={[styles.rowDivider, { borderTopColor: colors.border }]} />

        <View style={styles.paidRow}>
          <Avatar name={payer?.name || '?'} size={40} />
          <Text style={[styles.paidText, { color: colors.text }]} numberOfLines={1}>
            <Text style={{ fontWeight: '600' }}>{payerIsYou ? 'You' : payer?.name || '…'}</Text> paid {money}
          </Text>
        </View>
      </Card>

      {expense.notes ? (
        <View style={styles.group}>
          <SectionTitle>Notes</SectionTitle>
          <Card style={styles.notes}>
            <Text style={[styles.notesText, { color: colors.text }]}>{expense.notes}</Text>
          </Card>
        </View>
      ) : null}

      <ConfirmModal
        visible={confirmOpen}
        title="Delete this expense?"
        message="Its bill will be deleted too."
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onConfirm={doDelete}
        onCancel={() => setConfirmOpen(false)}
      />

      <Modal visible={billOpen} animationType="fade" onRequestClose={() => setBillOpen(false)} statusBarTranslucent>
        <SafeAreaView style={styles.viewer}>
          <Pressable style={styles.close} onPress={() => setBillOpen(false)} hitSlop={12} accessibilityLabel="Close">
            <Ionicons name="close" size={28} color="#fff" />
          </Pressable>
          <BillImage bill={expense.bill} style={styles.full} contentFit="contain" />
        </SafeAreaView>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.xl, paddingBottom: spacing.xxl },

  // Summary row: category icon, title/amount/meta, bill thumbnail.
  summary: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, padding: spacing.lg },
  catSquare: { width: 56, height: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  summaryMain: { flex: 1, gap: spacing.xs },
  title: { fontSize: font.heading, fontWeight: '600', letterSpacing: -0.2 },
  amount: { fontSize: font.display, fontWeight: '800', letterSpacing: -0.5 },
  meta: { fontSize: font.small, lineHeight: 19, marginTop: 2 },
  billBox: { width: 64, height: 64, borderRadius: radius.md },
  billCenter: { alignItems: 'center', justifyContent: 'center' },
  billDashed: { borderWidth: 1, borderStyle: 'dashed' },

  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth },
  paidRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  paidText: { flex: 1, fontSize: font.body },

  group: { gap: spacing.sm },
  notes: { padding: spacing.lg },
  notesText: { fontSize: font.body, lineHeight: 22 },

  viewer: { flex: 1, backgroundColor: '#000' },
  close: { position: 'absolute', top: 50, right: 20, zIndex: 2 },
  full: { flex: 1 },
});
