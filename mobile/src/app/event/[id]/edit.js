/**
 * Edit event (route: /event/:id/edit)
 *
 *   Change name, date or description (PATCH /events/:id), or delete the
 *   event with all its expenses and bills (DELETE /events/:id) after a
 *   confirmation.
 */
import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useRequest } from '@/hooks/use-request';
import { EventForm } from '@/components/event-form';
import { Button } from '@/components/button';
import { CenteredState } from '@/components/screen';
import { api } from '@/lib/api';
import { spacing } from '@/theme';

export default function EditEvent() {
  const { id } = useLocalSearchParams();
  const { data, error, loading, refresh } = useRequest(`/events/${id}`);

  if (loading || (error && !data)) return <CenteredState error={error} onRetry={refresh} />;
  const event = data.event;

  const save = async (values) => {
    await api.patch(`/events/${id}`, values);
    router.back();
  };

  const confirmDelete = () =>
    Alert.alert(
      `Delete "${event.name}"?`,
      `This deletes the event and all ${event.expenseCount} of its expenses and bills. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.del(`/events/${id}`);
              router.dismissTo('/');
            } catch (err) {
              Alert.alert('Could not delete', err.message);
            }
          },
        },
      ]
    );

  return (
    <EventForm initial={event} onSubmit={save} submitLabel="Save changes">
      <View style={{ marginTop: spacing.lg }}>
        <Button title="Delete event" icon="trash-outline" variant="danger" onPress={confirmDelete} />
      </View>
    </EventForm>
  );
}
