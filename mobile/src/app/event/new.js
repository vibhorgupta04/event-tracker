/**
 * New event (route: /event/new, modal)
 *
 *   Creates the event with its first people (POST /events), then replaces
 *   this modal with the new event's page.
 */
import { router } from 'expo-router';
import { EventForm } from '@/components/event-form';
import { api } from '@/lib/api';

export default function NewEvent() {
  /** Create, then open the event in place of the form. */
  const create = async (values) => {
    const { event } = await api.post('/events', values);
    router.dismiss();
    router.push(`/event/${event.id}`);
  };

  return <EventForm withPeople onSubmit={create} submitLabel="Create event" />;
}
