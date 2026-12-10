/**
 * Add expense (route: /expense/new?eventId=..., modal)
 *
 *   Loads the event for its people, then posts the form as multipart
 *   (POST /events/:eventId/expenses) so a bill photo can ride along.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/context/auth';
import { useRequest } from '@/hooks/use-request';
import { ExpenseForm } from '@/components/expense-form';
import { CenteredState } from '@/components/screen';
import { api } from '@/lib/api';

export default function NewExpense() {
  const { eventId } = useLocalSearchParams();
  const { user } = useAuth();
  const { data, error, loading, refresh } = useRequest(`/events/${eventId}`);

  if (loading || (error && !data)) return <CenteredState error={error} onRetry={refresh} />;

  const save = async (formData) => {
    await api.post(`/events/${eventId}/expenses`, formData);
    router.back();
  };

  return <ExpenseForm people={data.event.people} currency={user?.currency} onSubmit={save} />;
}
