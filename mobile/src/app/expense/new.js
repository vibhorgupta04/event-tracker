/**
 * Add expense (route: /expense/new?eventId=..., modal)
 *
 *   Loads the event for its people, then posts the form as multipart
 *   (POST /events/:eventId/expenses) so a bill photo can ride along. If the
 *   user came in via the event screen's Scan shortcut, a bill is already
 *   waiting in pending-bill and is pre-attached to the form.
 */
import { useMemo } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/context/auth';
import { useRequest } from '@/hooks/use-request';
import { ExpenseForm } from '@/components/expense-form';
import { CenteredState } from '@/components/screen';
import { api } from '@/lib/api';
import { takePendingBill } from '@/lib/pending-bill';

export default function NewExpense() {
  const { eventId } = useLocalSearchParams();
  const { user } = useAuth();
  const { data, error, loading, refresh } = useRequest(`/events/${eventId}`);
  // Take the scanned bill once, on first render, so it isn't re-attached if
  // the user comes back later.
  const initial = useMemo(() => {
    const bill = takePendingBill();
    return bill ? { bill } : undefined;
  }, []);

  if (loading || (error && !data)) return <CenteredState error={error} onRetry={refresh} />;

  const save = async (formData) => {
    await api.post(`/events/${eventId}/expenses`, formData);
    router.back();
  };

  return <ExpenseForm people={data.event.people} currency={user?.currency} initial={initial} onSubmit={save} />;
}
