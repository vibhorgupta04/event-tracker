/**
 * Expense details (route: /expense/:id)
 *
 *   Amount, title, who paid, category, date, notes and the bill photo.
 *   Tapping the bill opens it full screen. Edit and Delete live here.
 */
import { useLayoutEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/theme';
import { useAuth } from '@/context/auth';
import { useRequest } from '@/hooks/use-request';
import { Avatar, Card, CategoryIcon, ListRow, SectionTitle } from '@/components/bits';
import { BillImage } from '@/components/bill';
import { Button } from '@/components/button';
import { ConfirmModal } from '@/components/confirm-modal';
import { CenteredState } from '@/components/screen';
import { api } from '@/lib/api';
import { alert } from '@/lib/alert';
import { getCategory } from '@/lib/categories';
import { formatDate, formatMoney } from '@/lib/format';
import { font, radius, spacing } from '@/theme';

export default function ExpenseDetails() {
  const { id } = useLocalSearchParams();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const { user } = useAuth();
  const expenseReq = useRequest(`/expenses/${id}`);
  const expense = expenseReq.data?.expense;
  // The event is needed only for the payer's name.
  const eventReq = useRequest(expense ? `/events/${expense.eventId}` : null);
  const [billOpen, setBillOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable hitSlop={8} onPress={() => router.push(`/expense/${id}/edit`)} accessibilityLabel="Edit expense">
          <Ionicons name="create-outline" size={22} color={colors.text} />
        </Pressable>
      ),
    });
  }, [navigation, id, colors.text]);

  if (expenseReq.loading || (expenseReq.error && !expense)) {
    return <CenteredState error={expenseReq.error} onRetry={expenseReq.refresh} />;
  }

  const category = getCategory(expense.category);
  const payer = eventReq.data?.event.people.find((p) => p.id === expense.paidBy);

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
      <View style={styles.hero}>
        <CategoryIcon category={expense.category} size={56} />
        <Text style={[styles.amount, { color: colors.text }]}>{formatMoney(expense.amount, user?.currency)}</Text>
        <Text style={[styles.title, { color: colors.textMuted }]}>{expense.title}</Text>
      </View>

      <Card>
        <ListRow left={<Avatar name={payer?.name || '?'} size={28} />} title={payer?.name || '…'} subtitle="Paid by" />
        <ListRow icon={category.icon} iconColor={category.color} title={category.label} subtitle="Category" />
        <ListRow icon="calendar-outline" title={formatDate(expense.date)} subtitle="Date" last />
      </Card>

      {expense.notes ? (
        <View style={styles.group}>
          <SectionTitle>Notes</SectionTitle>
          <Card style={styles.notes}>
            <Text style={[styles.notesText, { color: colors.text }]}>{expense.notes}</Text>
          </Card>
        </View>
      ) : null}

      {expense.bill ? (
        <View style={styles.group}>
          <SectionTitle>Bill</SectionTitle>
          {expense.bill.mimeType === 'application/pdf' ? (
            <Card style={styles.notes}>
              <Text style={{ color: colors.textMuted }}>PDF attached: {expense.bill.name || 'bill.pdf'}</Text>
            </Card>
          ) : (
            <Pressable onPress={() => setBillOpen(true)} accessibilityLabel="Open bill">
              <BillImage bill={expense.bill} style={[styles.bill, { backgroundColor: colors.surfaceAlt }]} />
            </Pressable>
          )}
        </View>
      ) : null}

      <Button title="Delete expense" icon="trash-outline" variant="danger" onPress={() => setConfirmOpen(true)} />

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
  hero: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  amount: { fontSize: font.display + 4, fontWeight: '700', letterSpacing: -0.5 },
  title: { fontSize: font.title },
  group: { gap: spacing.sm },
  notes: { padding: spacing.lg },
  notesText: { fontSize: font.body, lineHeight: 22 },
  bill: { width: '100%', height: 260, borderRadius: radius.lg },
  viewer: { flex: 1, backgroundColor: '#000' },
  close: { position: 'absolute', top: 50, right: 20, zIndex: 2 },
  full: { flex: 1 },
});
