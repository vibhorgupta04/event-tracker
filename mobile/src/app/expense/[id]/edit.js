/**
 * Edit expense (route: /expense/:id/edit)
 *
 *   Same form as "Add expense", prefilled. Sends PATCH /expenses/:id as
 *   multipart; a new photo replaces the bill, removing it sends removeBill.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/context/auth';
import { useRequest } from '@/hooks/use-request';
import { ExpenseForm } from '@/components/expense-form';
import { CenteredState } from '@/components/screen';
import { api } from '@/lib/api';

export default function EditExpense() {
  const { id } = useLocalSearchParams();
  const { user } = useAuth();
  const expenseReq = useRequest(`/expenses/${id}`);
  const expense = expenseReq.data?.expense;
  const eventReq = useRequest(expense ? `/events/${expense.eventId}` : null);

  const failed = expenseReq.error || eventReq.error;
  if (!expense || !eventReq.data) {
    return <CenteredState error={failed} onRetry={() => (expenseReq.refresh(), eventReq.refresh())} />;
  }

  const save = async (formData) => {
    await api.patch(`/expenses/${id}`, formData);
    router.back();
  };

  return (
    <ExpenseForm
      key={expense.id}
      people={eventReq.data.event.people}
      currency={user?.currency}
      initial={expense}
      onSubmit={save}
      submitLabel="Save changes"
    />
  );
}
