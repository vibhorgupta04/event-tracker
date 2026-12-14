/**
 * Edit event (route: /event/:id/edit)
 *
 *   Change name, date or description (PATCH /events/:id), or delete the
 *   event with all its expenses and bills (DELETE /events/:id) after a
 *   confirmation.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useRequest } from '@/hooks/use-request';
import { EventForm } from '@/components/event-form';
import { Button } from '@/components/button';
import { ConfirmModal } from '@/components/confirm-modal';
import { CenteredState } from '@/components/screen';
import { api } from '@/lib/api';
import { alert } from '@/lib/alert';
import { spacing } from '@/theme';

export default function EditEvent() {
  const { id } = useLocalSearchParams();
  const { data, error, loading, refresh } = useRequest(`/events/${id}`);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (loading || (error && !data)) return <CenteredState error={error} onRetry={refresh} />;
  const event = data.event;

  const save = async (values) => {
    await api.patch(`/events/${id}`, values);
    router.back();
  };

  const doDelete = async () => {
    setDeleting(true);
    try {
      await api.del(`/events/${id}`);
      router.dismissTo('/');
    } catch (err) {
      setDeleting(false);
      setConfirmOpen(false);
      alert('Could not delete', err.message);
    }
  };

  return (
    <EventForm initial={event} onSubmit={save} submitLabel="Save changes">
      <View style={{ marginTop: spacing.lg }}>
        <Button title="Delete event" icon="trash-outline" variant="danger" onPress={() => setConfirmOpen(true)} />
      </View>
      <ConfirmModal
        visible={confirmOpen}
        title={`Delete "${event.name}"?`}
        message={`This deletes the event and all ${event.expenseCount} of its expenses and bills. This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onConfirm={doDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </EventForm>
  );
}
